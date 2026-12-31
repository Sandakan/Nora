import path from 'path';

import { app } from 'electron';
import winston from 'winston';
// import { sendMessageToRenderer } from './main';

const IS_DEVELOPMENT = !app?.isPackaged || process.env.NODE_ENV === 'development';
export const DEBUG_LOGS_CLI_FLAG = '--debug-logs';
export const IS_DEBUG_LOGS_ENABLED = process.argv.includes(DEBUG_LOGS_CLI_FLAG);

export interface LogOptions {
  preventLoggingToConsole?: boolean;
  sendToRenderer?: MessageToRendererProps;
}

// type LogType = 'MAIN' | 'UI';

// const defaultLogOptions: LogOptions = {
//   preventLoggingToConsole: false
// };

export type LogMessageTypes = 'INFO' | 'WARN' | 'ERROR';

// const objectToString = (obj?: Record<string, unknown>) => {
//   if (obj) {
//     for (const x of Object.keys(obj)) {
//       const property = obj[x];
//       if (property instanceof Error) {
//         obj[x] = `${property.message}\r${property.stack}`;
//       }
//     }
//
//     const str = JSON.stringify(obj);
//     return str;
//   }
//   return '';
// };

const getMinTwoWidthNums = (num: number) => {
  if (num >= 10) return num.toString();
  return `0${num}`;
};

const getLogFilePath = () => {
  const logSaveFolder = path?.join(app?.getPath('userData'), 'logs');

  const date = new Date();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const year = date.getFullYear();
  const formattedDate = `${year}-${getMinTwoWidthNums(month)}-${getMinTwoWidthNums(day)}`;

  const appState = IS_DEVELOPMENT ? 'dev' : 'prod';
  const logFileName = `${formattedDate}.${appState}.log.txt`;

  const logFilePath = path?.join(logSaveFolder, logFileName);
  return logFilePath;
};

export const logFilePath = getLogFilePath();

const DEFAULT_LOGGER_LEVEL = IS_DEVELOPMENT || IS_DEBUG_LOGS_ENABLED ? 'debug' : 'info';

const transports = {
  console: new winston.transports.Console({
    level: 'debug',
    format: winston.format.combine(
      winston.format.timestamp({
        format: 'YYYY-MM-DD hh:mm:ss.SSS A'
      }),
      winston.format.json({ deterministic: true }),
      winston.format.colorize({ all: true }),
      winston.format.simple()
    )
  }),
  file: new winston.transports.File({
    level: DEFAULT_LOGGER_LEVEL,
    filename: logFilePath
  })
};

const log = winston.createLogger({
  transports: [transports.console, transports.file]
});
//   message: Error | string,
//   data?: Record<string, unknown>,
//   messageType: LogMessageTypes = 'INFO',
//   logOptions?: LogOptions,
//   logType: LogType = 'MAIN'
// ) => {
//   let mes: string;
//
//   if (message instanceof Error) mes = message.message;
//   else mes = message.replaceAll('\n', '\n\t');
//
//   const options: LogOptions = { ...defaultLogOptions, ...logOptions };
//
//   if (options.sendToRenderer) sendMessageToRenderer(options.sendToRenderer);
//
//   if (messageType !== 'INFO') mes = mes.toUpperCase();
//   const str = `\n[${new Date().toUTCString()}] [${logType}] = ${mes}\n\t${objectToString(data)}`;
//   // appendFileSync(logFilePath, str, { encoding: 'utf-8' });
//
//   if (!options?.preventLoggingToConsole) {
//     if (messageType === 'ERROR') pinoLogger.error(str);
//     else if (messageType === 'WARN') pinoLogger.warn(str);
//     else pinoLogger.info(str);
//   }
// };

export const toggleVerboseLogs = (isEnabled: boolean) => {
  // Object.values(transports).forEach((transport) => {
  //   if (isEnabled) {
  //     transport.level = 'verbose';
  //   } else {
  //     transport.level = DEFAULT_LOGGER_LEVEL;
  //   }
  // });
  if (isEnabled) {
    transports.console.level = 'silly';
    transports.file.level = 'silly';
  } else {
    transports.console.level = DEFAULT_LOGGER_LEVEL;
    transports.file.level = DEFAULT_LOGGER_LEVEL;
  }
};

// # NPM LOG LEVELS
//   error: 0,
//   warn: 1,
//   info: 2,
//   http: 3,
//   verbose: 4,
//   debug: 5,
//   silly: 6

const getProcessTag = (data: unknown): string => {
  if (
    data &&
    typeof data === 'object' &&
    'process' in data &&
    typeof (data as { process?: unknown }).process === 'string'
  ) {
    return (data as { process: string }).process;
  }
  return 'MAIN';
};

const sanitizeLogMessage = (message: string): string =>
  typeof message === 'string' ? message.replace(/[\r\n]+/g, ' ') : String(message ?? '');

const MAX_SERIALIZE_DEPTH = 5;

export const serializeLogValue = (
  value: unknown,
  seen = new WeakSet<object>(),
  depth = 0
): unknown => {
  if (value === null || typeof value !== 'object') return value;

  if (seen.has(value)) return '[Circular]';
  if (depth >= MAX_SERIALIZE_DEPTH) return value instanceof Error ? value.message : value;

  seen.add(value);

  if (value instanceof Error) {
    const errWithExtras = value as Error & { code?: unknown; cause?: unknown };
    const serialized: Record<string, unknown> = {
      name: value.name,
      message: value.message,
      stack: value.stack
    };

    if (errWithExtras.code !== undefined) {
      serialized.code = errWithExtras.code;
    }
    if (errWithExtras.cause !== undefined) {
      serialized.cause = serializeLogValue(errWithExtras.cause, seen, depth + 1);
    }

    for (const key of Object.keys(value)) {
      if (!(key in serialized)) {
        serialized[key] = serializeLogValue(
          (value as unknown as Record<string, unknown>)[key],
          seen,
          depth + 1
        );
      }
    }

    return serialized;
  }

  if (value instanceof Date || value instanceof RegExp) return value;

  if (Array.isArray(value)) {
    return value.map((item) => serializeLogValue(item, seen, depth + 1));
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value)) {
    out[key] = serializeLogValue(val, seen, depth + 1);
  }
  return out;
};

const logger = {
  info: (message: string, data = {} as object) => {
    log.info(sanitizeLogMessage(message), {
      process: getProcessTag(data),
      data: serializeLogValue(data)
    });
  },
  error: (message: string, data = {} as object, error?: unknown) => {
    log.error(sanitizeLogMessage(message), {
      process: getProcessTag(data),
      error: error !== undefined ? serializeLogValue(error) : undefined,
      data: serializeLogValue(data)
    });
  },
  warn: (message: string, data = {} as object) => {
    log.warn(sanitizeLogMessage(message), {
      process: getProcessTag(data),
      data: serializeLogValue(data)
    });
  },
  debug: (message: string, data = {} as object) => {
    log.debug(sanitizeLogMessage(message), {
      process: getProcessTag(data),
      data: serializeLogValue(data)
    });
  },
  silly: (message: string, data = {} as object) => {
    log.silly(sanitizeLogMessage(message), {
      process: getProcessTag(data),
      data: serializeLogValue(data)
    });
  },
  verbose: (message: string, data = {} as object) => {
    log.verbose(sanitizeLogMessage(message), {
      process: getProcessTag(data),
      data: serializeLogValue(data)
    });
  }
};

export default logger;
