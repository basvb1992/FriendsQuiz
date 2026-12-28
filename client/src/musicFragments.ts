export const fragmentSeconds = 15;

export function youtubeVideo(value: string): { id: string; startSeconds?: number } | undefined {
  if (!URL.canParse(value.trim())) return;
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return;
  const youtube = ['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname);
  const path = url.pathname.replace(/\/$/, '');
  const embedded = /^\/(?:embed|shorts)\/([A-Za-z0-9_-]{11})$/.exec(path);
  const id = url.hostname === 'youtu.be' ? path.slice(1)
    : youtube && path === '/watch' && url.searchParams.getAll('v').length === 1 ? url.searchParams.get('v')
    : (youtube || url.hostname === 'www.youtube-nocookie.com') && embedded ? embedded[1] : null;
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return;
  const timestamp = url.searchParams.get('t') ?? url.searchParams.get('start') ?? new URLSearchParams(url.hash.slice(1)).get('t');
  let startSeconds: number | undefined;
  if (timestamp && /^\d+$/.test(timestamp)) startSeconds = Number(timestamp);
  else if (timestamp) {
    const time = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(timestamp);
    if (time && time[0]) startSeconds = Number(time[1] ?? 0) * 3600 + Number(time[2] ?? 0) * 60 + Number(time[3] ?? 0);
  }
  return { id, startSeconds };
}

type VideoRange = { videoId: string; startSeconds: number; endSeconds: number };
export type YouTubePlayer = {
  cueVideoById: (range: VideoRange) => void;
  loadVideoById: (range: VideoRange) => void;
  pauseVideo: () => void;
  getCurrentTime: () => number;
  destroy: () => void;
};
type PlayerEvent = { target: YouTubePlayer; data: number };
type YouTubeApi = {
  Player: new (element: HTMLIFrameElement, options: { events: {
    onReady: (event: PlayerEvent) => void;
    onStateChange: (event: PlayerEvent) => void;
    onError: (event: PlayerEvent) => void;
    onAutoplayBlocked: () => void;
  } }) => YouTubePlayer;
};
let apiPromise: Promise<YouTubeApi> | undefined;

export function loadYouTubeApi(): Promise<YouTubeApi> {
  const youtubeWindow = window as Window & { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void };
  if (youtubeWindow.YT?.Player) return Promise.resolve(youtubeWindow.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement('script');
    const previous = youtubeWindow.onYouTubeIframeAPIReady;
    const complete = () => {
      previous?.();
      if (!youtubeWindow.YT?.Player) { fail(); return; }
      window.clearTimeout(timeout);
      resolve(youtubeWindow.YT);
    };
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      if (youtubeWindow.onYouTubeIframeAPIReady === complete) youtubeWindow.onYouTubeIframeAPIReady = previous;
      apiPromise = undefined;
      reject(new Error('YouTube player API could not load.'));
    };
    const timeout = window.setTimeout(fail, 12_000);
    youtubeWindow.onYouTubeIframeAPIReady = complete;
    script.src = 'https://www.youtube.com/iframe_api';
    script.referrerPolicy = 'strict-origin-when-cross-origin';
    script.onerror = fail;
    document.head.append(script);
  });
  return apiPromise;
}
