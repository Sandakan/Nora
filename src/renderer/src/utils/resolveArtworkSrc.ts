const DEFAULT_LOCAL_FILE_PROTOCOL = 'nora://localfiles/';
const LOCAL_FILE_PROTOCOL_REGEX = /^nora:[/\\]{1,2}localfiles[/\\]{1,2}/i;
const WEB_URL_REGEX = /^https?:\/\//i;

const resolveArtworkSrc = (artworkPath: string | undefined, fallbackSrc: string): string => {
  if (!artworkPath) return fallbackSrc;
  if (WEB_URL_REGEX.test(artworkPath) || LOCAL_FILE_PROTOCOL_REGEX.test(artworkPath)) {
    return artworkPath;
  }
  return `${DEFAULT_LOCAL_FILE_PROTOCOL}${artworkPath}`;
};

export default resolveArtworkSrc;
