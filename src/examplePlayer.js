const dialog = document.getElementById('exampleDialog');
const video = document.getElementById('exampleVideo');
const toggle = document.getElementById('exampleToggle');
const seek = document.getElementById('exampleSeek');
const status = document.getElementById('exampleStatus');
let request;

function showError() {
  toggle.disabled = seek.disabled = true;
  status.textContent = 'Could not load this example. Close it and try again.';
}

async function play() {
  try {
    await video.play();
  } catch (error) {
    // A browser may require a second tap after the download.
    if (error.name === 'NotAllowedError') toggle.focus();
    else if (error.name !== 'AbortError') showError();
  }
}

export async function playExample(level) {
  document.getElementById('exampleTitle').textContent = level.name;
  toggle.disabled = seek.disabled = true;
  toggle.textContent = 'Play';
  seek.value = 0;
  status.textContent = 'Loading example…';
  dialog.showModal();
  request = new AbortController();
  const {signal} = request;
  try {
    // A local blob supports seeking even in the iOS bundle's custom URL scheme.
    const response = await fetch(new URL('./examples/' + level.id + '.mp4', import.meta.url), {signal});
    if (!response.ok) throw new Error('Missing example');
    const clip = await response.blob();
    if (signal.aborted) return;
    video.src = URL.createObjectURL(clip);
    play();
  } catch {
    if (!signal.aborted) showError();
  }
}

video.onloadedmetadata = () => {
  status.textContent = '';
  seek.max = video.duration;
  toggle.disabled = seek.disabled = false;
};
video.onplay = () => { toggle.textContent = 'Pause'; };
video.onpause = () => { toggle.textContent = 'Play'; };
video.onended = () => { toggle.textContent = 'Replay'; };
video.onerror = showError;
video.ontimeupdate = () => { seek.value = video.currentTime; };
seek.oninput = () => { video.currentTime = seek.valueAsNumber; };
toggle.onclick = () => video.paused ? play() : video.pause();
document.getElementById('exampleClose').onclick = () => dialog.close();
dialog.onclose = () => {
  request.abort();
  video.pause();
  URL.revokeObjectURL(video.src);
  video.removeAttribute('src');
  video.load();
};
