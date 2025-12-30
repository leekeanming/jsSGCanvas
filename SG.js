// Get references to the canvas and toolbar elements
const canvas = document.getElementById('drawCanvas');
const ctx = canvas.getContext('2d');  // 2D drawing context for the canvas

// Set up drawing style for the canvas context
ctx.strokeStyle = '#000';      // Draw in black
ctx.lineWidth = 3;             // Line thickness in pixels
ctx.lineCap = 'round';         // Rounded end caps on lines
ctx.lineJoin = 'round';        // Rounded corners on connected lines

// AudioContext for sound generation (Web Audio API)
const AudioContext = window.AudioContext || window.webkitAudioContext;
const audioCtx = new AudioContext();

// Variables to handle drawing state
let isDrawing = false;      // whether the mouse is currently pressed and drawing
let isPlaying = false;      // whether a playback of recorded strokes is in progress (optional use)
let isPaused = false;
let pauseTime = 0;
let playbackStartTime = 0;
let playbackTimers = [];
/*let oscillator = null;      // current oscillator generating sound (if any) */

// Variables for recording strokes
let recording = false;
let recordedStrokes = [];   // Array to store recorded strokes (each stroke is a list of points with timestamps)
let currentStroke = null;   // Current stroke being recorded
let recordStartTime = 0;    // Timestamp when recording started

let bgMusic = null;
let selectedMusicEl = null;

let recordedMusic = null;
let recordedMusicEvents = [];

document.querySelectorAll('.musicSelector img').forEach(img => {
  img.addEventListener('click', () => {
    // Toggle selection
    if (img.classList.contains('selected')) {
      img.classList.remove('selected');
      selectedMusicEl = null;

      // Stop music if playing
      if (bgMusic) {
        bgMusic.pause();
        bgMusic = null;
      }
    } else {
      // Deselect any other
      document.querySelectorAll('.musicSelector img').forEach(i => i.classList.remove('selected'));
      img.classList.add('selected');
      selectedMusicEl = img;

      if (recording && selectedMusicEl) {
        recordedMusicEvents.push({
          src: selectedMusicEl.dataset.src,
          time: Date.now() - recordStartTime // when it happened during recording
        });
      }

      // Change the music if already recording or playing
      const newSrc = selectedMusicEl.dataset.src;
      if (recording && newSrc) {
        if (bgMusic) {
          bgMusic.pause();
        }
        bgMusic = new Audio(newSrc);
        bgMusic.loop = true;
        bgMusic.volume = 0.5;
        bgMusic.play().catch(e => console.log("Playback failed:", e));
      }
    }
  });
});

/**
 * Function to start the tone (sound) when drawing starts.
 * It creates an OscillatorNode (sine wave at 440Hz) and starts it.
 */
/*
function startTone() {
  // Resume audio context if it's suspended (necessary in some browsers to allow sound)
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  // Create an oscillator node (sound source)
  oscillator = audioCtx.createOscillator();
  oscillator.type = 'sine';  // Sine wave tone (smooth beep)
  oscillator.frequency.setValueAtTime(440, audioCtx.currentTime); // 440 Hz tone (A4 note):contentReference[oaicite:2]{index=2}
  oscillator.connect(audioCtx.destination); // Connect sound to output (speakers)
  oscillator.start();  // Start generating sound
}
*/

/**
 * Function to stop the currently playing tone.
 */
/*
function stopTone() {
  if (oscillator) {
    oscillator.stop();    // Stop the oscillator sound
    oscillator.disconnect(); // Disconnect it (cleanup)
    oscillator = null;
  }
}
*/

function PopSlide(pop, duration = 4000) {
  const box = document.getElementById('Pop');
  box.textContent = pop;
  box.classList.add('show');
  setTimeout(() => {
    box.classList.remove('show');
  }, duration);
}

/**
 * Begin a new drawing stroke.
 * Called on mousedown (when user starts drawing).
*/
function beginStroke(x, y) {
  isDrawing = true;
  ctx.beginPath();          // Start a new path for drawing:contentReference[oaicite:3]{index=3}
  ctx.moveTo(x, y);         // Set the starting point of the line at the mouse position
  // If recording, start a new stroke record
  if (recording) {
    currentStroke = { points: [] };
    recordedStrokes.push(currentStroke);
    recordStartTime = recordStartTime || Date.now();  // if first stroke of recording, set start time
    const timeOffset = Date.now() - recordStartTime;
    // Record the starting point with time offset
    currentStroke.points.push({ x, y, time: timeOffset });
  }
}

/**
 * Continue an active stroke to a new point.
 * Called on mousemove (while drawing).
*/
function continueStroke(x, y) {
  // Draw line to new point
  ctx.lineTo(x, y);
  ctx.stroke();            // Render the line segment on canvas
  // If recording, save this point with timestamp
  if (recording && currentStroke) {
    const timeOffset = Date.now() - recordStartTime;
    currentStroke.points.push({ x, y, time: timeOffset });
  }
}

/**
 * End the current stroke.
 * Called on mouseup (when user stops drawing).
*/
function endStroke() {
  isDrawing = false;
  // If recording, end the current stroke
  if (recording) {
    currentStroke = null;
  }
  // Stop the drawing tone when stroke ends
  //stopTone();
}

/**
 * Clear the canvas completely.
*/
function clearCanvas() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

/**
 * Play back the recorded strokes on the canvas in order, using the saved timing.
 * This will redraw the strokes exactly as they were drawn originally.
*/
function clearPlaybackTimers() {
  playbackTimers.forEach(id => clearTimeout(id));
  playbackTimers = [];
}
function getTotalDurationMs() {
  // last drawing time
  const lastPoint = recordedStrokes.flatMap(s => s.points || []).pop();
  const lastStrokeTime = lastPoint?.time || 0;

  // last music event time
  const lastMusicTime = recordedMusicEvents.reduce((max, e) => Math.max(max, e.time || 0), 0);

  return Math.max(lastStrokeTime, lastMusicTime);
}
function getCurrentMusicAtTime(t) {
  let current = null;

  for (const e of recordedMusicEvents) {
    const time = e.time ?? 0;
    if (time <= t) current = e;
    else break;                 
  }
  return current; // null or {src,time}
}
function startMusicAtOffSet(offsetMs) {
  // stop current first
  if (bgMusic) {
    bgMusic.pause();
    bgMusic = null;
  }

  const current = getCurrentMusicAtTime(offsetMs);
  if (current && current.src) {
    bgMusic = new Audio(current.src);
    bgMusic.loop = true;
    bgMusic.volume = 0.5;

    // jump into the song where we paused/resumed
    const seconds = (offsetMs - current.time) / 1000;
    bgMusic.currentTime = Math.max(0, seconds);

    bgMusic.play().catch(e => console.log("Music resume failed:", e));
  }
  
  // schedule future changes AFTER offset
  scheduleMusicEvents(recordedMusicEvents, offsetMs);
}
function scheduleStrokesFromOffset(offsetMs) {
  recordedStrokes.forEach(stroke => {
    const pts = stroke.points || [];
    if (pts.length === 0) return;

    // first point index that should happen after offset
    let startIdx = pts.findIndex(p => (p.time ?? 0) >= offsetMs);
    if (startIdx === -1) return; // stroke already finished

    // If we resume in the middle of a stroke, start from previous point (so the line continues)
    const beginFrom = (startIdx > 0) ? pts[startIdx - 1] : pts[0];

    // Begin path timer
    const beginDelay = Math.max(0, (beginFrom.time ?? 0) - offsetMs);
    const beginTimer = setTimeout(() => {
      ctx.beginPath();
      ctx.moveTo(beginFrom.x, beginFrom.y);
    }, beginDelay);
    playbackTimers.push(beginTimer);

    // If we began at pts[0], next line starts at index 1; otherwise start at startIdx
    const firstLineIdx = (startIdx > 0) ? startIdx : 1;

    for (let i = firstLineIdx; i < pts.length; i++) {
      const p = pts[i];
      const delay = Math.max(0, (p.time ?? 0) - offsetMs);

      const lineTimer = setTimeout(() => {
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }, delay);

      playbackTimers.push(lineTimer);
    }
  });
}
function stopPlayback(ended = false) {
  isPlaying = false;
  isPaused = false;
  pauseTime = 0;

  clearPlaybackTimers();
  
  if (bgMusic) {
    bgMusic.pause();
    bgMusic = null;
  }

  const btn = document.getElementById('playBtn');
  btn.textContent = ended ? 'Replay' : 'Play';
}
function pausePlayback() {
  isPaused = true;
  pauseTime = Date.now();

  clearPlaybackTimers();

  if (bgMusic) bgMusic.pause();
}
function resumePlayback() {
  isPaused = false;

  const offsetMs = pauseTime - playbackStartTime; // how far into playback we were
  playbackStartTime = Date.now() - offsetMs;      // keep timeline correct

  // resume music + schedule future changes
  startMusicAtOffSet(offsetMs);

  // resume drawing from offset
  scheduleStrokesFromOffset(offsetMs);

  // schedule end again
  const total = getTotalDurationMs();
  const remaining = Math.max(0, total - offsetMs) + 200;
  const endTimer = setTimeout(() => stopPlayback(true), remaining);
  playbackTimers.push(endTimer);
}
function startPlaybackFromBeginning() {
  clearCanvas();
  clearPlaybackTimers();

  // stop any old music
  if (bgMusic) {
    bgMusic.pause();
    bgMusic = null;
  }

  isPlaying = true;
  isPaused = false;
  pauseTime = 0;
  playbackStartTime = Date.now();

  document.getElementById('playBtn').textContent = 'Pause';

  // start music timeline + strokes timeline at 0ms
  startMusicAtOffSet(0);
  scheduleStrokesFromOffset(0);

  // when done -> show Replay
  const total = getTotalDurationMs();
  const endTimer = setTimeout(() => stopPlayback(true), total + 200);
  playbackTimers.push(endTimer);
}
function playbackRecording() {
  const btn = document.getElementById('playBtn');

  if (!isPlaying) {
    // Play / Replay
    startPlaybackFromBeginning();
    return;
  } 
  if (!isPaused) {
    // Pause
    pausePlayback();
    btn.textContent = 'Play';
    return;
  }

  // Resume
  btn.textContent = 'Pause';
  if (bgMusic) bgMusic.play().catch(() => {});
  resumePlayback();

  // Optional: After the last stroke finishes, you could set isPlaying = false (not precisely tracked here).
  // For simplicity, we assume user will not interact/ draw during playback.
}

function scheduleMusicEvents(events, offset = 0) {
  for (const event of events) {
    // IMPORTANT: skip events that already happened (or equal to offset)
    if (event.time <= offset) continue;

    const delay = event.time - offset;
    const timer = setTimeout(() => {
      if (bgMusic) {
        bgMusic.pause();
        bgMusic = null;
      }

      if (event.src) {
        bgMusic = new Audio(event.src);
        bgMusic.loop = true;
        bgMusic.volume = 0.5;
        bgMusic.play().catch(e => console.log("Music error:", e));
      } 
    }, delay);

    playbackTimers.push(timer);
  }
}

/**
 * Save the recorded strokes to a JSON file by triggering a download.
*/
function saveRecording() {
  if (recordedStrokes.length === 0) {
    PopSlide("No drawing recorded to save!");
    return;
  }
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(recordedStrokes, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", "strokes.json");
  // Append to body (required in some browsers for click to work), then remove
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();           // Trigger file download:contentReference[oaicite:4]{index=4}
  document.body.removeChild(downloadAnchor);
}

/**
 * Load a JSON file (of recorded strokes) and store it for playback.
 * This is called after the user selects a file in the hidden file input.
*/
function loadRecordingFromFile(file) {
  const reader = new FileReader();
  reader.onload = (event) => {
    try {
      const jsonData = JSON.parse(event.target.result);
      recordedStrokes = jsonData;
      PopSlide("Recording loaded! Click Play to replay the drawing.");
    } catch (err) {
      PopSlide("Failed to load JSON: " + err);
    }
  };
  reader.readAsText(file);
}

// *** Event Listeners Setup ***

// Drawing events on canvas
canvas.addEventListener('mousedown', (e) => {
  // Only start drawing if not in playback mode
  if (isPlaying) return;
  const rect = canvas.getBoundingClientRect();
  // Calculate x, y coordinates of mouse relative to canvas top-left
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  beginStroke(x, y);
  //startTone();  // start sound as drawing begins
});
canvas.addEventListener('mousemove', (e) => {
  if (!isDrawing) return;   // draw only when mouse is held down
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  continueStroke(x, y);
});
canvas.addEventListener('mouseup', () => {
  if (!isDrawing) return;
  endStroke();
});
canvas.addEventListener('mouseleave', () => {
  // If mouse leaves canvas while drawing, end the stroke and sound
  if (isDrawing) {
    endStroke();
  }
});

// Button events
document.getElementById('clearBtn').addEventListener('click', () => {
  clearCanvas();
  // (Optionally, if you want to also clear recorded data on Clear, you can:)
  // recordedStrokes = [];
});
document.getElementById('recordBtn').addEventListener('click', (e) => {
  if (!recording) {
    // Start recording
    recording = true;
    recordedStrokes = [];
    recordStartTime = Date.now();
    recordedMusicEvents = [];
    if (selectedMusicEl) {
      recordedMusicEvents.push({
        src: selectedMusicEl.dataset.src,
        time: 0
      });
    }
    e.target.textContent = 'Stop Recording';
    PopSlide("Recording started. Draw on the canvas to record strokes.");

    // Start background music if a track is selected
    if (selectedMusicEl) {
      console.log("Selected music element:", selectedMusicEl);
      const src = selectedMusicEl.dataset.src;
      bgMusic = new Audio(src);
      bgMusic.loop = true;
      bgMusic.volume = 0.5;
      bgMusic.play().catch(e => console.log("Playback failed:", e));

      // ⏺️ Save the music source and the exact time recording started
      recordedMusic = {
        src: src,
        offset: Date.now() // capture the start time
      };
    }

  } else {
    // Stop recording
    recording = false;
    e.target.textContent = 'Start Recording';
    PopSlide("Recording stopped.");
    // After stopping, you can optionally inspect recordedStrokes in console for debugging:
    recordedMusicEvents.push({
      src: null,
      time: Date.now() - recordStartTime
    });
    console.log("Recorded strokes data:", recordedStrokes);

    // Stop background music
    if (bgMusic) {
      bgMusic.pause();
      bgMusic = null;
    }

    if (recordedMusic) {
      recordedMusic.offset = Date.now() - recordedMusic.offset; // how long into song drawing started
    }
  }
});
document.getElementById('playBtn').addEventListener('click', () => {
  if (recording) {
    PopSlide("Stop recording before playback.");
    return;
  }
  if (recordedStrokes.length === 0) {
    PopSlide("No recording to play! Please draw and record something first.");
    return;
  }
  playbackRecording();
});
document.getElementById('saveBtn').addEventListener('click', () => {
  if (recording) {
    PopSlide("Stop recording before saving.");
    return;
  }
  saveRecording();
});
document.getElementById('loadBtn').addEventListener('click', () => {
  if (recording) {
    PopSlide("Stop recording before loading a file.");
    return;
  }
  // Trigger click on hidden file input to open file dialog
  document.getElementById('fileInput').click();
});
// When a file is selected via the hidden file input, load it
document.getElementById('fileInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) {
    loadRecordingFromFile(file);
  }
});