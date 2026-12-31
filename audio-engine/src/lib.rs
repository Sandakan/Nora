pub mod analysis;
pub mod device_watcher;
pub mod devices;
pub mod dsp;
pub mod engine;
pub mod logger;
pub mod resampler;
pub mod ring_buffer;
pub mod media_controls;
pub mod ticker;

#[cfg(test)]
mod tests;

use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi_derive::napi;
use std::sync::{Arc, Mutex, Weak};
use lazy_static::lazy_static;

use device_watcher::DeviceWatcher;
use engine::PlayerEngine;

lazy_static! {
    static ref DEVICE_WATCHER: Arc<Mutex<DeviceWatcher>> = Arc::new(Mutex::new(DeviceWatcher::new()));
    static ref GLOBAL_ENGINE: Arc<Mutex<PlayerEngine>> = {
        let engine = Arc::new(Mutex::new(PlayerEngine::new()));
        let weak_engine = Arc::downgrade(&engine);
        {
            let mut eng = engine.lock().unwrap();
            eng.set_recovery_trigger(move |gen| {
                let weak_clone = weak_engine.clone();
                let _ = std::thread::Builder::new()
                    .name("nora-stream-recovery".into())
                    .spawn(move || {
                        run_recovery(weak_clone, gen);
                    });
            });
        }

        // Start device watcher for dynamic default output hot-switching & device updates
        let weak_watcher_engine = Arc::downgrade(&engine);
        {
            let mut watcher = DEVICE_WATCHER.lock().unwrap();
            watcher.start(
                move |_new_default| {
                    if let Some(engine_arc) = weak_watcher_engine.upgrade() {
                        if let Ok(mut eng) = engine_arc.lock() {
                            if eng.is_default_device_selected() {
                                log::info!("Device watcher detected default output switch; initiating hot-switch...");
                                let _ = eng.hot_switch_device();
                            }
                        }
                    }
                },
                Some(Box::new(|default_dev, devices| {
                    if let Ok(guard) = ON_DEVICES_CHANGED_CALLBACK.lock() {
                        if let Some(ref tsfn) = *guard {
                            let payload = JsDevicesChangedPayload {
                                default_device: default_dev,
                                devices,
                            };
                            let _ = tsfn.call(Ok(payload), ThreadsafeFunctionCallMode::NonBlocking);
                        }
                    }
                })),
            );
        }

        engine
    };
    static ref ON_ENDED_CALLBACK: Arc<Mutex<Option<ThreadsafeFunction<()>>>> = Arc::new(Mutex::new(None));
    static ref ON_ERROR_CALLBACK: Arc<Mutex<Option<ThreadsafeFunction<String>>>> = Arc::new(Mutex::new(None));
    static ref ON_TICK_CALLBACK: Arc<Mutex<Option<ThreadsafeFunction<JsEngineTickPayload>>>> = Arc::new(Mutex::new(None));
    static ref ON_TRANSITIONED_CALLBACK: Arc<Mutex<Option<ThreadsafeFunction<String>>>> = Arc::new(Mutex::new(None));
    static ref ON_DEVICES_CHANGED_CALLBACK: Arc<Mutex<Option<ThreadsafeFunction<JsDevicesChangedPayload>>>> = Arc::new(Mutex::new(None));
}

fn run_recovery(weak_engine: Weak<Mutex<PlayerEngine>>, target_generation: u64) {
    let delays = [
        std::time::Duration::from_millis(100),
        std::time::Duration::from_millis(300),
        std::time::Duration::from_millis(600),
        std::time::Duration::from_millis(1000),
        std::time::Duration::from_millis(1500),
    ];

    let mut last_error = String::new();

    for (attempt, delay) in delays.iter().enumerate() {
        if !delay.is_zero() {
            std::thread::sleep(*delay);
        }

        let engine_arc = match weak_engine.upgrade() {
            Some(arc) => arc,
            None => return,
        };

        let mut engine = match engine_arc.lock() {
            Ok(g) => g,
            Err(_) => return,
        };

        if engine.generation() != target_generation || engine.is_stopped() {
            log::debug!("Aborting stream recovery: playback generation changed or stopped.");
            engine.reset_recovering();
            return;
        }

        log::info!("Attempting audio stream recovery (attempt {}/{})...", attempt + 1, delays.len());
        match engine.rebuild_stream() {
            Ok(()) => {
                log::info!("Audio stream successfully recovered and rebuilt.");
                engine.reset_recovering();
                return;
            }
            Err(err) => {
                log::warn!("Audio stream rebuild attempt {} failed: {}", attempt + 1, err);
                last_error = err;
            }
        }
    }

    log::error!("Audio stream recovery exhausted all retries. Last error: {}", last_error);
    if let Some(engine_arc) = weak_engine.upgrade() {
        if let Ok(engine) = engine_arc.lock() {
            engine.reset_recovering();
            engine.trigger_fatal_error(format!("Audio stream error: {}", last_error));
        }
    }
}

#[napi(js_name = "engineOnEnded")]
pub fn engine_on_ended(callback: ThreadsafeFunction<()>) -> napi::Result<()> {
    let mut cb = ON_ENDED_CALLBACK
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock callback mutex"))?;
    *cb = Some(callback);
    Ok(())
}

#[napi(js_name = "engineOnError")]
pub fn engine_on_error(callback: ThreadsafeFunction<String>) -> napi::Result<()> {
    let mut cb = ON_ERROR_CALLBACK
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock error callback mutex"))?;
    *cb = Some(callback);
    Ok(())
}

#[napi(object)]
pub struct JsEngineTickPayload {
    pub position: f64,
    pub timestamp_ms: f64,
    pub is_playing: bool,
}

#[napi(object)]
pub struct JsDevicesChangedPayload {
    pub default_device: String,
    pub devices: Vec<String>,
}

#[napi(js_name = "engineOnDevicesChanged")]
pub fn engine_on_devices_changed(
    callback: ThreadsafeFunction<JsDevicesChangedPayload>,
) -> napi::Result<()> {
    let mut cb = ON_DEVICES_CHANGED_CALLBACK
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock devices changed callback mutex"))?;
    *cb = Some(callback);
    Ok(())
}

#[napi(js_name = "engineOnTick")]
pub fn engine_on_tick(callback: ThreadsafeFunction<JsEngineTickPayload>) -> napi::Result<()> {
    let mut cb = ON_TICK_CALLBACK
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock tick callback mutex"))?;
    *cb = Some(callback);

    let cb_clone = ON_TICK_CALLBACK.clone();
    let mut engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.set_tick_callback(move |payload: ticker::EngineTickPayload| {
        if let Ok(guard) = cb_clone.lock() {
            if let Some(ref tsfn) = *guard {
                let js_payload = JsEngineTickPayload {
                    position: payload.position,
                    timestamp_ms: payload.timestamp_ms,
                    is_playing: payload.is_playing,
                };
                let _ = tsfn.call(Ok(js_payload), ThreadsafeFunctionCallMode::NonBlocking);
            }
        }
    });

    Ok(())
}

#[napi(js_name = "engineOnTransitioned")]
pub fn engine_on_transitioned(callback: ThreadsafeFunction<String>) -> napi::Result<()> {
    let mut cb = ON_TRANSITIONED_CALLBACK
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock transitioned callback mutex"))?;
    *cb = Some(callback);

    let cb_clone = ON_TRANSITIONED_CALLBACK.clone();
    let mut engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.set_transitioned_callback(move |path: String| {
        if let Ok(guard) = cb_clone.lock() {
            if let Some(ref tsfn) = *guard {
                let _ = tsfn.call(Ok(path), ThreadsafeFunctionCallMode::NonBlocking);
            }
        }
    });

    Ok(())
}

#[napi(js_name = "enginePreload")]
pub fn engine_preload(path: String, fallback_duration: Option<f64>) -> napi::Result<()> {
    let mut engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.preload_file(&path, fallback_duration)
        .map_err(|e| napi::Error::from_reason(e))?;
    Ok(())
}

#[napi(js_name = "ping")]
pub fn ping() -> String {
    "pong from audio-engine".to_string()
}

#[derive(Clone)]
#[napi(object)]
pub struct JsMediaMetadata {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub duration_secs: Option<f64>,
    pub cover_url: Option<String>,
}

impl From<JsMediaMetadata> for media_controls::CachedMetadata {
    fn from(m: JsMediaMetadata) -> Self {
        Self {
            title: m.title,
            artist: m.artist,
            album: m.album,
            duration_secs: m.duration_secs,
            cover_url: m.cover_url,
        }
    }
}

#[napi(js_name = "engineInitMediaControls")]
pub fn engine_init_media_controls(
    hwnd_buf: Option<napi::bindgen_prelude::Buffer>,
    callback: ThreadsafeFunction<String>,
) -> napi::Result<()> {
    let hwnd_ptr: Option<*mut std::ffi::c_void> = hwnd_buf.and_then(|buf| {
        let slice = buf.as_ref();
        if slice.len() == 8 {
            let mut arr = [0u8; 8];
            arr.copy_from_slice(slice);
            let ptr_val = usize::from_ne_bytes(arr);
            if ptr_val != 0 {
                Some(ptr_val as *mut std::ffi::c_void)
            } else {
                None
            }
        } else if slice.len() == 4 {
            let mut arr = [0u8; 4];
            arr.copy_from_slice(slice);
            let ptr_val = u32::from_ne_bytes(arr) as usize;
            if ptr_val != 0 {
                Some(ptr_val as *mut std::ffi::c_void)
            } else {
                None
            }
        } else {
            None
        }
    });

    media_controls::init_media_controls(hwnd_ptr, callback)
        .map_err(|e| napi::Error::from_reason(e))?;
    Ok(())
}

#[napi(js_name = "engineUpdateMetadata")]
pub fn engine_update_metadata(metadata: JsMediaMetadata) -> napi::Result<()> {
    media_controls::update_metadata(metadata.into())
        .map_err(|e| napi::Error::from_reason(e))?;
    Ok(())
}

#[napi(object)]
pub struct LoadOptions {
    pub auto_play: Option<bool>,
    pub volume: Option<f64>,
    pub playback_rate: Option<f64>,
    pub fallback_duration: Option<f64>,
    pub metadata: Option<JsMediaMetadata>,
}

#[napi(object)]
pub struct JsAudioMetadata {
    pub duration_secs: f64,
    pub sample_rate: u32,
    pub channels: u32,
}

#[napi(js_name = "engineLoad")]
pub fn engine_load(path: String, options: Option<LoadOptions>) -> napi::Result<JsAudioMetadata> {
    let mut engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;

    let auto_play = options.as_ref().and_then(|o| o.auto_play).unwrap_or(true);
    let volume = options.as_ref().and_then(|o| o.volume).unwrap_or(1.0) as f32;
    let playback_rate = options.as_ref().and_then(|o| o.playback_rate).unwrap_or(1.0) as f32;
    let fallback_duration = options.as_ref().and_then(|o| o.fallback_duration);

    let on_end = {
        let cb_clone = ON_ENDED_CALLBACK.clone();
        Some(move || {
            let _ = std::thread::spawn(|| {
                let _ = media_controls::set_playback_stopped();
            });
            if let Ok(guard) = cb_clone.lock() {
                if let Some(ref tsfn) = *guard {
                    let _ = tsfn.call(Ok(()), ThreadsafeFunctionCallMode::NonBlocking);
                }
            }
        })
    };

    let on_err = {
        let cb_clone = ON_ERROR_CALLBACK.clone();
        Some(move |err_msg: String| {
            if let Ok(guard) = cb_clone.lock() {
                if let Some(ref tsfn) = *guard {
                    let _ = tsfn.call(Ok(err_msg), ThreadsafeFunctionCallMode::NonBlocking);
                }
            }
        })
    };

    let meta = engine
        .load_file(
            &path,
            auto_play,
            volume,
            playback_rate,
            fallback_duration,
            on_end,
            on_err,
        )
        .map_err(|e| napi::Error::from_reason(e))?;

    if let Some(opts) = options.as_ref() {
        if let Some(ref m) = opts.metadata {
            if let Err(e) = media_controls::update_metadata(m.clone().into()) {
                log::warn!("Failed to update media controls metadata on load: {}", e);
            }
        }
    }

    if auto_play {
        if let Err(e) = media_controls::set_playback_playing(Some(0.0)) {
            log::warn!("Failed to set playback playing on load: {}", e);
        }
    } else {
        if let Err(e) = media_controls::set_playback_paused(Some(0.0)) {
            log::warn!("Failed to set playback paused on load: {}", e);
        }
    }

    Ok(JsAudioMetadata {
        duration_secs: meta.duration_secs,
        sample_rate: meta.sample_rate,
        channels: meta.channels,
    })
}

#[napi(js_name = "enginePlay")]
pub fn engine_play(path: String) -> napi::Result<()> {
    let mut engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;

    let on_end = {
        let cb_clone = ON_ENDED_CALLBACK.clone();
        Some(move || {
            let _ = std::thread::spawn(|| {
                let _ = media_controls::set_playback_stopped();
            });
            if let Ok(guard) = cb_clone.lock() {
                if let Some(ref tsfn) = *guard {
                    let _ = tsfn.call(Ok(()), ThreadsafeFunctionCallMode::NonBlocking);
                }
            }
        })
    };

    let on_err = {
        let cb_clone = ON_ERROR_CALLBACK.clone();
        Some(move |err_msg: String| {
            if let Ok(guard) = cb_clone.lock() {
                if let Some(ref tsfn) = *guard {
                    let _ = tsfn.call(Ok(err_msg), ThreadsafeFunctionCallMode::NonBlocking);
                }
            }
        })
    };

    engine
        .play_file::<fn(ticker::EngineTickPayload), _, _>(
            &path,
            None,
            on_end,
            on_err,
        )
        .map_err(|e| napi::Error::from_reason(e))?;

    if let Err(e) = media_controls::set_playback_playing(Some(0.0)) {
        log::warn!("Failed to set playback playing on enginePlay: {}", e);
    }
    Ok(())
}

#[napi(js_name = "enginePause")]
pub fn engine_pause() -> napi::Result<()> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    let pos = engine.get_position();
    engine.pause();
    if let Err(e) = media_controls::set_playback_paused(Some(pos)) {
        log::warn!("Failed to set playback paused on enginePause: {}", e);
    }
    Ok(())
}

#[napi(js_name = "engineResume")]
pub fn engine_resume() -> napi::Result<()> {
    let mut engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    let pos = engine.get_position();
    engine.resume().map_err(|e| napi::Error::from_reason(e))?;
    if let Err(e) = media_controls::set_playback_playing(Some(pos)) {
        log::warn!("Failed to set playback playing on engineResume: {}", e);
    }
    Ok(())
}

#[napi(js_name = "engineStop")]
pub fn engine_stop() -> napi::Result<()> {
    let mut engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.stop();
    if let Err(e) = media_controls::set_playback_stopped() {
        log::warn!("Failed to set playback stopped on engineStop: {}", e);
    }
    Ok(())
}

#[napi(js_name = "engineSetPlaybackStatus")]
pub fn engine_set_playback_status(status: String, progress_secs: Option<f64>) -> napi::Result<()> {
    media_controls::set_playback_status(&status, progress_secs)
        .map_err(|e| napi::Error::from_reason(e))?;
    Ok(())
}

#[napi(js_name = "engineSeek")]
pub fn engine_seek(position_secs: f64) -> napi::Result<()> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.seek(position_secs);
    if engine.is_playing() {
        let _ = media_controls::set_playback_playing(Some(position_secs));
    } else {
        let _ = media_controls::set_playback_paused(Some(position_secs));
    }
    Ok(())
}

#[napi(js_name = "engineSetVolume")]
pub fn engine_set_volume(volume: f64) -> napi::Result<()> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.set_volume(volume as f32);
    Ok(())
}

#[napi(js_name = "engineSetVolumeWithRamp")]
pub fn engine_set_volume_with_ramp(target: f64, duration_ms: u32) -> napi::Result<()> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.set_volume_with_ramp(target as f32, duration_ms);
    Ok(())
}

#[napi(js_name = "engineGetPosition")]
pub fn engine_get_position() -> napi::Result<f64> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    Ok(engine.get_position())
}

#[napi(js_name = "engineGetDuration")]
pub fn engine_get_duration() -> napi::Result<f64> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    Ok(engine.get_duration())
}

#[napi(js_name = "engineIsPlaying")]
pub fn engine_is_playing() -> napi::Result<bool> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    Ok(engine.is_playing())
}

#[napi(js_name = "engineIsEnded")]
pub fn engine_is_ended() -> napi::Result<bool> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    Ok(engine.is_ended())
}

#[napi(js_name = "engineGetDefaultDevice")]
pub fn engine_get_default_device() -> napi::Result<Option<String>> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    Ok(engine.get_default_device_name())
}

#[napi(js_name = "engineListDevices")]
pub fn engine_list_devices() -> napi::Result<Vec<String>> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    Ok(engine.list_devices())
}

#[napi(js_name = "engineSetDevice")]
pub fn engine_set_device(device_name: Option<String>) -> napi::Result<()> {
    let mut engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.set_device(device_name);
    Ok(())
}

#[napi(js_name = "engineSetPlaybackRate")]
pub fn engine_set_playback_rate(rate: f64) -> napi::Result<()> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.set_playback_rate(rate as f32);
    Ok(())
}

#[napi(js_name = "engineSetEqBand")]
pub fn engine_set_eq_band(frequency_hz: f64, gain_db: f64) -> napi::Result<()> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.set_eq_band(frequency_hz as f32, gain_db as f32);
    Ok(())
}

#[napi(js_name = "engineSetEqGains")]
pub fn engine_set_eq_gains(gains: Vec<f64>) -> napi::Result<()> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    let gains_f32: Vec<f32> = gains.into_iter().map(|g| g as f32).collect();
    engine.set_eq_gains(&gains_f32);
    Ok(())
}

#[napi(js_name = "engineSetEqPreAmp")]
pub fn engine_set_eq_pre_amp(gain_db: f64) -> napi::Result<()> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.set_eq_pre_amp(gain_db as f32);
    Ok(())
}

#[napi(js_name = "engineResetEq")]
pub fn engine_reset_eq() -> napi::Result<()> {
    let engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.reset_eq();
    Ok(())
}

#[napi(js_name = "engineDestroy")]
pub fn engine_destroy() -> napi::Result<()> {
    let mut engine = GLOBAL_ENGINE
        .lock()
        .map_err(|_| napi::Error::from_reason("Failed to lock engine mutex"))?;
    engine.stop();
    let _ = media_controls::set_playback_stopped();
    if let Ok(mut watcher) = DEVICE_WATCHER.lock() {
        watcher.stop();
    }
    Ok(())
}

#[napi(js_name = "engineAnalyzeAudioFeatures")]
pub async fn engine_analyze_audio_features(path: String) -> napi::Result<analysis::JsAudioFeatures> {
    napi::tokio::task::spawn_blocking(move || {
        analysis::analyze_audio_file(&path).map_err(napi::Error::from_reason)
    })
    .await
    .map_err(|e| napi::Error::from_reason(format!("Analysis task failed: {}", e)))?
}
