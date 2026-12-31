/** Limit the higher-resolution layout to the iOS asset card style verified in Safari. */
export function getLiveSvgScale(uri: string, platform: string): number {
  if (platform !== 'ios') return 1;
  try {
    const url = new URL(uri);
    return url.protocol === 'https:' &&
      url.hostname.toLowerCase() === 'agent-api.nodeseek.org' &&
      /^\/open\/server\/[a-z0-9_-]+\.svg$/i.test(url.pathname) &&
      url.searchParams.get('style') === 'boarding' &&
      !url.username &&
      !url.password &&
      !url.port
      ? 3
      : 1;
  } catch {
    return 1;
  }
}

/** The SVG is loaded unchanged. Only the surrounding HTML image layout is scaled. */
export function buildLiveSvgHtml(uri: string, scale: number): string {
  const url = JSON.stringify(uri).replace(/</g, '\\u003c');
  const scaled = scale === 3;
  const canvasStyle = scaled
    ? '.canvas{position:absolute;top:0;left:0;width:300%;height:300%;transform:scale(0.3333333333);transform-origin:top left}'
    : '';
  const image = scaled ? '<div class="canvas"><img id="image"></div>' : '<img id="image">';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}${canvasStyle}img{display:block;width:100%;height:100%;object-fit:contain}</style></head><body>${image}<script>
      const image = document.getElementById('image');
      image.onload = () => window.ReactNativeWebView.postMessage(JSON.stringify({width:image.naturalWidth,height:image.naturalHeight}));
      image.onerror = () => window.ReactNativeWebView.postMessage(JSON.stringify({error:true}));
      image.src = ${url};
    </script></body></html>`;
}
