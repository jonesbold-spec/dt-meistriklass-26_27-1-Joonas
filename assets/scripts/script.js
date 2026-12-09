// Ink clock. The ink follows the time.

// The palette (the Boho Palettes colours). Each day picks one of these at
// random (see colorForDay).
const COLORS = [
  "#064B52", "#988A6F", "#CAB8A0", "#A64815",
  "#424E28", "#C96E37", "#D9B869", "#6B5422",
  "#6A7855", "#CEAE7B", "#845635", "#8A695A",
  "#3E1F1A", "#BC4E2B", "#B6BDAD", "#297C84",
];

// Makes a colour lighter. 0 keeps it the same, 1 makes it white.
function lighten(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(c + (255 - c) * amount);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

// How see-through each month is in the year view.
const YEAR_OPACITY = 0.45;

// A finished month is shrunk to this fraction of the canvas in the year view.
const MONTH_SWATCH_SCALE = 0.125;

// How far a finished month may be tilted in the year view, either way, in
// degrees.
const MONTH_TILT = 30;

// In the year view, the finished days of the month being drawn have this
// opacity. The current day is always fully solid.
const CURRENT_MONTH_OPACITY = 0.9;

// Picks a random colour for every day of a year, once, and remembers it.
// The pick is seeded by the year and day, so every computer gets the same
// colour on the same day and reloading the page keeps it.
// A day never gets the same colour as the day before it.
const dayColorCache = {};
function dayColors(year) {
  if (!dayColorCache[year]) {
    const picks = [];
    for (let day = 1; day <= 366; day++) {
      const random = mulberry32(year * 1000 + day);
      let pick = Math.floor(random() * COLORS.length);
      if (day > 1 && pick === picks[day - 2]) pick = (pick + 1) % COLORS.length;
      picks.push(pick);
    }
    dayColorCache[year] = picks;
  }
  return dayColorCache[year];
}

// The colour of one calendar day. month is 0 for January. day starts at 1.
function colorForDate(year, month, day) {
  return COLORS[dayColors(year)[dayOfYearOf(year, month, day) - 1]];
}

// Which day of the year a date is. January 1st is 1.
function dayOfYearOf(year, month, day) {
  return Math.round((Date.UTC(year, month, day) - Date.UTC(year, 0, 0)) / 86400000);
}

// The colour for the day in t.
function colorForDay(t) {
  return colorForDate(t.year, t.month, t.dayOfMonth);
}

function initPage() {
  const canvas = document.getElementById("canvas");
  if (canvas) startClock(canvas, TIME);
}

document.addEventListener("DOMContentLoaded", initPage);

// Makes random numbers that are the same on every computer.
// The seed is the starting number. Same seed, same numbers.
// Do not edit this function.
function mulberry32(seed) {
  let state = seed >>> 0;
  return function () {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// Builds one ink spot as a list of points around a center.
// cx, cy is the center. radius is the size.
// 7 is the smallest number of bumps. 5 is how many extra bumps it might add.
// 0.55 is the shortest bump. 0.55 + 0.9 is the longest.
function inkBlob(cx, cy, radius, random) {
  const lobes = 7 + Math.floor(random() * 5);
  const spin = random() * Math.PI * 2;
  return Array.from({ length: lobes }, (_, i) => {
    const angle = spin + (i / lobes) * Math.PI * 2;
    const r = radius * (0.55 + random() * 0.9);
    return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
  });
}

// Draws one ink spot that was already built. Leave this alone
// unless you want a different kind of outline.
function drawInkBlob(ctx, points) {
  ctx.beginPath();
  traceInkBlob(ctx, points);
  ctx.fill();
}

// The outline of one ink spot, added to the shape being built (without
// filling it), so many spots can be filled at once.
function traceInkBlob(ctx, points) {
  const n = points.length;
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    ctx.bezierCurveTo(
      p1.x + (p2.x - p0.x) / 6,
      p1.y + (p2.y - p0.y) / 6,
      p2.x - (p3.x - p1.x) / 6,
      p2.y - (p3.y - p1.y) / 6,
      p2.x,
      p2.y,
    );
  }
  ctx.closePath();
}

// Steps from the previous point to the next one.
// 0.1 is the chance of a random jump. 0.1 is 10%. 0.5 is half the time.
// The 2 is how sharp the turn can be. Bigger means it can turn harder.
// If a step would leave the box, it bounces back inside.
function nextPoint(last, minX, minY, maxX, maxY, distance, random) {
  let angle = last.angle + (random() - 0.5) * 2;
  let x = last.x + Math.cos(angle) * distance;
  let y = last.y + Math.sin(angle) * distance;
  if (random() < 0.1) {
    x = minX + random() * (maxX - minX);
    y = minY + random() * (maxY - minY);
  } else {
    if (x < minX || x > maxX) angle = Math.PI - angle;
    if (y < minY || y > maxY) angle = -angle;
    x = Math.min(maxX, Math.max(minX, last.x + Math.cos(angle) * distance));
    y = Math.min(maxY, Math.max(minY, last.y + Math.sin(angle) * distance));
  }
  return { x, y, angle };
}

// Adds ink spots inside one square until there are `count` points.
// The first point is only the starting place. It is not drawn.
// Math.sqrt(blobRadius) + 2 is how far each new spot steps.
// Make the 2 bigger if you want the spots farther apart.
function grow(positions, x0, y0, size, count, radius, random) {
  const [minRadius, maxRadius] = radius;
  while (positions.length < count) {
    const last = positions[positions.length - 1];
    const blobRadius = minRadius + random() * (maxRadius - minRadius);
    const padding = blobRadius;
    const point = nextPoint(
      last,
      x0 + padding,
      y0 + padding,
      x0 + size - padding,
      y0 + size - padding,
      Math.sqrt(blobRadius) + 2,
      random,
    );
    positions.push({
      ...point,
      blob: inkBlob(point.x, point.y, blobRadius, random),
    });
  }
}

// A finished day is shrunk to this fraction of the canvas (0.25 = 25%).
const SWATCH_SCALE = 0.25;

// The month view keeps the swatches of this many finished days, counting back
// from today. It slides forward day by day, so the canvas never empties when
// a new month starts.
const MONTH_VIEW_DAYS = 31;

// ---------------------------------------------------------------------------
// How a day is built
//
// A second is one ink spot (the original spot shape).
// A minute is one blob: the 60 spots of that minute, grown inside a square.
// An hour is 60 minute blobs, laid out in one of three formations:
//   "blob"    the minute blobs pile up into one big blob,
//   "arm"     they follow each other in a long, randomly bending line,
//   "splatter" they are flung around at random.
// Half of the big blobs and arms start at the seam, the right edge of the
// canvas, where it meets the mirrored second screen. The others, and all
// splatters, start somewhere random.
//
// Everything comes from seeds made of the date, so a day always redraws the
// same.

// The size of the square one minute blob grows in.
const MINUTE_SIZE = 32;

// How far a minute blob stays from the edges of the canvas. Only formations
// that start at the seam (the right edge) may run off it, so their ink joins
// the other screen.
const EDGE_PADDING = 10;

// How far ink that starts at the seam can run past the right edge, in
// pixels. The swatches of finished days keep this much extra room, so that
// ink is not cut off in them.
const SEAM_OVERFLOW = MINUTE_SIZE / 2;

// The three formations an hour can take, and how often each is picked.
// Here each one is equally likely.
const FORMATIONS = ["blob", "arm", "splatter"];

// The chance that a big blob or an arm starts at the seam. 0.5 is half.
const FROM_SEAM = 0.5;

// The seed of one hour of one day.
function hourSeed(year, dayOfYear, hour) {
  return year * 100000 + dayOfYear * 100 + hour;
}

// Where the 60 minute blobs of one hour go: a list of square corners.
// Builds them once and remembers the last few hours asked for.
const hourCache = new Map();
function hourPlan(year, dayOfYear, hour, width, height) {
  const key = `${year}-${dayOfYear}-${hour}-${width}x${height}`;
  if (hourCache.has(key)) return hourCache.get(key);

  const random = mulberry32(hourSeed(year, dayOfYear, hour));
  const half = MINUTE_SIZE / 2;
  // Where the middle of a minute blob may be.
  const minX = half + EDGE_PADDING;
  const minY = half + EDGE_PADDING;
  const maxY = height - half - EDGE_PADDING;
  // Folds a point that went outside back in, like a bounce.
  const fold = (v, lo, hi) => (v < lo ? Math.min(hi, 2 * lo - v) : v > hi ? Math.max(lo, 2 * hi - v) : v);

  const formation = FORMATIONS[Math.floor(random() * FORMATIONS.length)];
  const fromSeam = formation !== "splatter" && random() < FROM_SEAM;
  // Only formations that start at the seam may run off it (into the other
  // screen). Every other formation stays wholly inside the canvas.
  const maxX = fromSeam
    ? width - MINUTE_SIZE * 0.05
    : width - half - EDGE_PADDING;
  const start = {
    x: fromSeam ? maxX : minX + random() * (maxX - minX),
    y: minY + random() * (maxY - minY),
  };

  const centers = [];
  if (formation === "blob") {
    // Each new minute lands somewhere near the middle. The pile grows wider
    // as the hour goes on. 0.22 is how loose the pile is.
    for (let m = 0; m < 60; m++) {
      const angle = random() * Math.PI * 2;
      const distance = MINUTE_SIZE * 0.22 * Math.sqrt(m) * Math.sqrt(random());
      centers.push({
        x: fold(start.x + Math.cos(angle) * distance, minX, maxX),
        y: fold(start.y + Math.sin(angle) * distance, minY, maxY),
      });
    }
  } else if (formation === "arm") {
    // Each minute steps on from the last one. The line wobbles and slowly
    // bends one way (the curl). From the seam it first heads away from it.
    let angle = fromSeam ? Math.PI + (random() - 0.5) * 1.2 : random() * Math.PI * 2;
    const curl = (random() - 0.5) * 0.08;
    const step = MINUTE_SIZE * 0.22;
    let { x, y } = start;
    for (let m = 0; m < 60; m++) {
      centers.push({ x, y });
      angle += (random() - 0.5) * 0.6 + curl;
      x += Math.cos(angle) * step;
      y += Math.sin(angle) * step;
      if (x < minX || x > maxX) angle = Math.PI - angle;
      if (y < minY || y > maxY) angle = -angle;
      x = fold(x, minX, maxX);
      y = fold(y, minY, maxY);
    }
  } else {
    // Splatter: minutes flung anywhere within 3 blob sizes of the start.
    for (let m = 0; m < 60; m++) {
      const angle = random() * Math.PI * 2;
      const distance = MINUTE_SIZE * 3 * Math.sqrt(random());
      centers.push({
        x: fold(start.x + Math.cos(angle) * distance, minX, maxX),
        y: fold(start.y + Math.sin(angle) * distance, minY, maxY),
      });
    }
  }

  const plan = {
    formation,
    fromSeam,
    corners: centers.map((c) => ({ x: c.x - half, y: c.y - half })),
  };
  hourCache.set(key, plan);
  if (hourCache.size > 30) hourCache.delete(hourCache.keys().next().value);
  return plan;
}

// The 60 spots (seconds) of one minute blob, grown inside its square like in
// the original. The first point is only the starting place. It is not drawn,
// so spot number s (1 to 60) is second s - 1.
function minuteSpots(year, dayOfYear, hour, minute, width, height) {
  const corner = hourPlan(year, dayOfYear, hour, width, height).corners[minute];
  const random = mulberry32(hourSeed(year, dayOfYear, hour) * 61 + minute + 1);
  const positions = [
    {
      x: corner.x + MINUTE_SIZE / 2,
      y: corner.y + MINUTE_SIZE / 2,
      angle: -Math.PI / 2,
    },
  ];
  grow(
    positions,
    corner.x,
    corner.y,
    MINUTE_SIZE,
    61,
    [MINUTE_SIZE * 0.15, MINUTE_SIZE * 0.025],
    random,
  );
  return positions;
}

// Draws the spots of one block, from spot `from` up to (not including) `to`.
// The first point of a block is only the starting place, so `from` is at
// least 1.
function drawSpots(ctx, positions, color, from, to) {
  ctx.fillStyle = color;
  for (let i = Math.max(1, from); i < Math.min(to, positions.length); i++) {
    drawInkBlob(ctx, positions[i].blob);
  }
}

// Draws whole finished minutes, from minute-of-the-day `from` up to (not
// including) `to`. All spots of a minute share one colour, so they go into one
// shape and are filled once per minute. That is much faster than filling every
// spot by itself, and looks the same.
// rough = true draws the spot outlines with straight lines instead of curves.
// Use it only for pictures that get shrunk, where nobody can see the
// difference; it is more than twice as fast.
function drawMinutes(ctx, year, dayOfYear, color, from, to, width, height, rough) {
  ctx.fillStyle = color;
  for (let m = from; m < to; m++) {
    const spots = minuteSpots(year, dayOfYear, Math.floor(m / 60), m % 60, width, height);
    ctx.beginPath();
    for (let i = 1; i < spots.length; i++) {
      const points = spots[i].blob;
      if (!rough) {
        traceInkBlob(ctx, points);
        continue;
      }
      ctx.moveTo(points[0].x, points[0].y);
      for (const p of points) ctx.lineTo(p.x, p.y);
      ctx.closePath();
    }
    ctx.fill();
  }
}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

// Lets go of a canvas's memory right away instead of waiting for the browser
// to notice it is not used any more. Matters on a small computer like a Pi.
function freeCanvas(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}

// Draws today, live, every second.
// The finished minutes of today are drawn once into their own picture and
// kept. Every second only that picture and the minute blob being drawn now
// are drawn. The blob being drawn is lighter (still wet), and its newest spot
// (this second) lighter still.
function makeTodayPainter(width, height) {
  const done = makeCanvas(width, height);
  const doneCtx = done.getContext("2d");
  let day = null; // which day `done` belongs to
  let drawn = 0; // how many minutes of the day are in `done`
  let current = null; // the minute blob being drawn now

  return function (ctx, t, live) {
    const key = `${t.year}-${t.dayOfYear}`;
    const minuteOfDay = t.hour * 60 + t.minute;
    const color = colorForDay(t);

    if (key !== day || drawn > minuteOfDay) {
      doneCtx.clearRect(0, 0, width, height);
      day = key;
      drawn = 0;
    }
    if (drawn < minuteOfDay) {
      drawMinutes(doneCtx, t.year, t.dayOfYear, color, drawn, minuteOfDay, width, height, false);
      drawn = minuteOfDay;
    }
    ctx.drawImage(done, 0, 0);

    const currentKey = `${key}-${minuteOfDay}`;
    if (!current || current.key !== currentKey) {
      current = {
        key: currentKey,
        spots: minuteSpots(t.year, t.dayOfYear, t.hour, t.minute, width, height),
      };
    }
    const newest = t.second + 1;
    if (!live) {
      drawSpots(ctx, current.spots, color, 1, newest + 1);
      return;
    }
    drawSpots(ctx, current.spots, lighten(color, 0.4), 1, newest);
    drawSpots(ctx, current.spots, lighten(color, 0.75), newest, newest + 1);
  };
}

// The last second of a day: how its finished picture looks.
function endOfDay(year, month, day) {
  return {
    year,
    month,
    dayOfMonth: day,
    dayOfYear: dayOfYearOf(year, month, day),
    hour: 23,
    minute: 59,
    second: 59,
  };
}

// The last second of a month: how its finished picture looks.
function endOfMonth(year, month) {
  const lastDay = Date.UTC(year, month + 1, 0);
  return {
    year,
    month,
    dayOfMonth: new Date(lastDay).getUTCDate(),
    dayOfYear: Math.round((lastDay - Date.UTC(year, 0, 0)) / 86400000),
    hour: 23,
    minute: 59,
    second: 59,
  };
}

// ---------------------------------------------------------------------------
// Working in the background
//
// Drawing old days takes a lot of work: one day is 86400 ink spots (one a second), and
// the year view needs every day of the year. Doing it all at once freezes the
// browser (and on a Raspberry Pi it can crash it). So old days are drawn in
// the background, a little at a time, one job after another. The clock keeps
// ticking in between, and the old days appear as they get done.

// How long (in milliseconds) background work may run before it lets the
// clock tick again.
const WORK_SLICE = 20;

let sliceStart = performance.now();
let jobs = Promise.resolve();
let jobsWaiting = 0;
window.inkBusy = false; // true while old days are still being drawn

// Lets the browser breathe if the current slice of work is used up.
async function breathe() {
  if (performance.now() - sliceStart < WORK_SLICE) return;
  await new Promise((resolve) => setTimeout(resolve, 0));
  sliceStart = performance.now();
}

// Runs a job after the jobs before it are done, so two jobs never draw at the
// same time.
function inBackground(job) {
  jobsWaiting++;
  window.inkBusy = true;
  const done = jobs.then(async () => {
    sliceStart = performance.now();
    try {
      return await job();
    } finally {
      jobsWaiting--;
      window.inkBusy = jobsWaiting > 0;
    }
  });
  jobs = done.catch((error) => console.error(error));
  return done;
}

// ---------------------------------------------------------------------------
// Remembering finished pictures between visits
//
// A finished day or month never changes, so its picture is saved in the
// browser (IndexedDB). The next time the page opens, it is loaded instead of
// drawn again. If the code that draws the ink changes, the saved pictures no
// longer match it, so they are thrown away (see pictureVersion).

// A short fingerprint of everything that decides how a finished picture looks.
// Change any of it and the old saved pictures are not used.
function pictureVersion() {
  const text = [
    COLORS,
    SWATCH_SCALE,
    MONTH_SWATCH_SCALE,
    dayColors,
    MINUTE_SIZE,
    EDGE_PADDING,
    FORMATIONS,
    FROM_SEAM,
    SEAM_OVERFLOW,
    inkBlob,
    traceInkBlob,
    nextPoint,
    grow,
    hourSeed,
    hourPlan,
    minuteSpots,
    drawMinutes,
    drawFinishedDay,
    makeDaySwatch,
    daySwatchSpot,
    makeMonthSwatch,
  ].join("|");
  let hash = 0;
  for (let i = 0; i < text.length; i++)
    hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

const store = (() => {
  let db = null;
  const opened = new Promise((resolve) => {
    try {
      const request = indexedDB.open("ink-clock", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("pictures");
      request.onsuccess = () => {
        db = request.result;
        resolve();
      };
      request.onerror = () => resolve();
    } catch {
      resolve(); // no storage (for example in some previews): draw every time
    }
  });

  function ask(mode, action) {
    return opened.then(
      () =>
        new Promise((resolve) => {
          if (!db) return resolve(null);
          try {
            const request = action(
              db.transaction("pictures", mode).objectStore("pictures"),
            );
            request.onsuccess = () => resolve(request.result ?? null);
            request.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        }),
    );
  }

  let version = null;
  const keyFor = (name) => `${(version ??= pictureVersion())}/${name}`;

  return {
    // Gives back the saved picture as an image, or null.
    async load(name) {
      const blob = await ask("readonly", (s) => s.get(keyFor(name)));
      if (!blob) return null;
      try {
        return await createImageBitmap(blob);
      } catch {
        return null;
      }
    },
    save(name, canvas) {
      if (!db) return;
      canvas.toBlob(
        (blob) => blob && ask("readwrite", (s) => s.put(blob, keyFor(name))),
      );
    },
  };
})();

// ---------------------------------------------------------------------------
// Finished days and months

// Draws a whole finished day, an hour at a time.
async function drawFinishedDay(ctx, year, month, day, width, height, rough) {
  const dayOfYear = dayOfYearOf(year, month, day);
  const color = colorForDate(year, month, day);
  for (let hour = 0; hour < 24; hour++) {
    drawMinutes(ctx, year, dayOfYear, color, hour * 60, hour * 60 + 60, width, height, rough);
    await breathe();
  }
}

// A finished day, drawn straight into its shrunk size. Its spot on the canvas
// is seeded by the date, so the swatch stays where it is on every redraw and
// every reload.
// The swatch is a little wider than the canvas (SEAM_OVERFLOW), so ink that
// ran off the seam is kept in it instead of being cut off with a straight
// edge.
async function makeDaySwatch(year, month, day, width, height) {
  const small = makeCanvas(
    Math.round((width + SEAM_OVERFLOW) * SWATCH_SCALE),
    Math.round(height * SWATCH_SCALE),
  );
  const ctx = small.getContext("2d");
  ctx.scale(small.width / (width + SEAM_OVERFLOW), small.height / height);
  await drawFinishedDay(ctx, year, month, day, width, height, true);
  return small;
}

function daySwatchSpot(year, month, day, width, height) {
  const random = mulberry32(year * 10000 + (month + 1) * 100 + day);
  const w = Math.round((width + SEAM_OVERFLOW) * SWATCH_SCALE);
  const h = Math.round(height * SWATCH_SCALE);
  return { x: random() * (width - w), y: random() * (height - h) };
}

// Day swatches kept in memory. Only the last few weeks are kept (see
// forgetOldDays), the rest is loaded from storage when needed.
const daySwatches = new Map();

// keep = true remembers the swatch in memory (for the days of the month view).
async function daySwatch(year, month, day, width, height, keep) {
  const name = `day/${year}-${month}-${day}/${width}x${height}`;
  if (daySwatches.has(name)) return daySwatches.get(name).image;

  let image = await store.load(name);
  if (!image) {
    image = await makeDaySwatch(year, month, day, width, height);
    store.save(name, image);
  }
  if (keep) daySwatches.set(name, { image, date: Date.UTC(year, month, day) });
  return image;
}

// Lets go of a swatch's memory, unless it is kept for the month view.
function letGo(image) {
  for (const swatch of daySwatches.values()) if (swatch.image === image) return;
  if (image.close) image.close();
  else freeCanvas(image);
}

// Lets go of the day swatches that are no longer in the month view.
function forgetOldDays(t) {
  const oldest = Date.UTC(t.year, t.month, t.dayOfMonth - MONTH_VIEW_DAYS - 1);
  for (const [name, swatch] of daySwatches) {
    if (swatch.date < oldest) {
      daySwatches.delete(name);
      letGo(swatch.image);
    }
  }
}

// A finished month: its day swatches with its last day full size on top,
// shrunk to MONTH_SWATCH_SCALE.
async function makeMonthSwatch(year, month, width, height) {
  const end = endOfMonth(year, month);
  // A little wider than the canvas, like a day swatch (see makeDaySwatch).
  const full = makeCanvas(width + SEAM_OVERFLOW, height);
  const ctx = full.getContext("2d");
  for (let day = 1; day < end.dayOfMonth; day++) {
    const spot = daySwatchSpot(year, month, day, width, height);
    const image = await daySwatch(year, month, day, width, height, false);
    ctx.drawImage(image, spot.x, spot.y);
    letGo(image);
  }
  await drawFinishedDay(ctx, year, month, end.dayOfMonth, width, height, false);

  const small = makeCanvas(
    Math.round(full.width * MONTH_SWATCH_SCALE),
    Math.round(height * MONTH_SWATCH_SCALE),
  );
  const smallCtx = small.getContext("2d");
  smallCtx.imageSmoothingQuality = "high"; // keeps the tiny month crisp
  smallCtx.drawImage(full, 0, 0, small.width, small.height);
  freeCanvas(full);
  return small;
}

async function monthSwatch(year, month, width, height) {
  const name = `month/${year}-${month}/${width}x${height}`;
  let image = await store.load(name);
  if (!image) {
    image = await makeMonthSwatch(year, month, width, height);
    store.save(name, image);
  }
  return image;
}

// Where a finished month lies in the year view: the middle of its swatch and
// its tilt. Seeded by the month, so it lies in the same place every time.
// The swatch keeps clear of the edges even when tilted.
function monthSwatchSpot(year, month, width, height) {
  const random = mulberry32(year * 100 + month + 5000000);
  const w = Math.round((width + SEAM_OVERFLOW) * MONTH_SWATCH_SCALE);
  const h = Math.round(height * MONTH_SWATCH_SCALE);
  const reach = Math.hypot(w, h) / 2;
  return {
    x: reach + random() * (width - 2 * reach),
    y: reach + random() * (height - 2 * reach),
    tilt: (random() * 2 - 1) * MONTH_TILT * (Math.PI / 180),
  };
}

// ---------------------------------------------------------------------------
// Backgrounds
//
// Everything behind today is one picture that only changes once a day (or
// once a month), so it is drawn once and reused every second.

// Makes a background picture that is rebuilt in the background whenever its
// key changes. `build(ctx, t, stillWanted)` draws it. `whenDone` is called
// once a new picture is ready.
function makeBackground(width, height, keyOf, build, whenDone) {
  let canvas = null;
  let key = null;

  return {
    // The picture for time t, or the one being built for it.
    at(t) {
      const wanted = keyOf(t);
      if (wanted !== key) {
        key = wanted;
        const next = makeCanvas(width, height);
        // Until the new one is done, keep showing the old one. The very
        // first time there is no old one, so it is shown while it grows.
        canvas = canvas || next;
        // If the date moved on in the meantime, this one is not needed.
        const dropUnlessShown = () => {
          if (canvas !== next) freeCanvas(next);
        };
        inBackground(async () => {
          if (key !== wanted) return dropUnlessShown();
          await build(next.getContext("2d"), t, () => key === wanted);
          if (key !== wanted) return dropUnlessShown();
          if (canvas !== next) freeCanvas(canvas);
          canvas = next;
          whenDone();
        });
      }
      return canvas;
    },
  };
}

// The finished days behind today. rolling = true keeps the last
// MONTH_VIEW_DAYS days, even from the month before (the month view).
// rolling = false keeps only the days of this calendar month (the year view).
function makeDaysBackground(width, height, rolling, dayOpacity, whenDone) {
  return makeBackground(
    width,
    height,
    (t) => `${t.year}-${t.month}-${t.dayOfMonth}`,
    async (ctx, t, stillWanted) => {
      const days = [];
      if (rolling) {
        for (let ago = MONTH_VIEW_DAYS; ago >= 1; ago--) {
          const d = new Date(Date.UTC(t.year, t.month, t.dayOfMonth - ago));
          days.push([d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]);
        }
      } else {
        for (let day = 1; day < t.dayOfMonth; day++)
          days.push([t.year, t.month, day]);
      }
      ctx.globalAlpha = dayOpacity;
      for (const [year, month, day] of days) {
        if (!stillWanted()) return;
        const image = await daySwatch(year, month, day, width, height, true);
        const spot = daySwatchSpot(year, month, day, width, height);
        ctx.drawImage(image, spot.x, spot.y);
      }
      ctx.globalAlpha = 1;
      forgetOldDays(t);
    },
    whenDone,
  );
}

// The earlier months of this year, as see-through swatches (the year view).
function makeMonthsBackground(width, height, whenDone) {
  return makeBackground(
    width,
    height,
    (t) => `${t.year}-${t.month}`,
    async (ctx, t, stillWanted) => {
      ctx.globalAlpha = YEAR_OPACITY;
      for (let month = 0; month < t.month; month++) {
        if (!stillWanted()) return;
        const image = await monthSwatch(t.year, month, width, height);
        const spot = monthSwatchSpot(t.year, month, width, height);
        ctx.save();
        ctx.translate(spot.x, spot.y);
        ctx.rotate(spot.tilt);
        ctx.drawImage(image, -image.width / 2, -image.height / 2);
        ctx.restore();
        letGo(image);
      }
      ctx.globalAlpha = 1;
    },
    whenDone,
  );
}

function startClock(canvas, time) {
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d");
  const paintToday = makeTodayPainter(width, height);

  // Each background is only made when its view is first opened.
  let monthDays, yearDays, yearMonths;

  const menu = document.getElementById("menu");
  const back = document.getElementById("back");
  // mirror.html has no menu. Add ?view=year to its link to see the year.
  let view = menu
    ? null
    : new URLSearchParams(location.search).get("view") || "month";

  // Shows a background as soon as it is ready, without waiting for the next
  // second.
  const repaint = () => paint(time.now());

  function paint(t) {
    if (!view) return;
    ctx.clearRect(0, 0, width, height);

    if (view === "month") {
      monthDays ??= makeDaysBackground(width, height, true, 1, repaint);
      ctx.drawImage(monthDays.at(t), 0, 0);
    } else {
      // Year view: earlier months as small see-through swatches underneath.
      // The finished days of this month are a little see-through. The month
      // being drawn stays fully solid otherwise. It only turns see-through
      // later, once it is finished and has become a swatch.
      // (This month's days are asked for first, so they are drawn first.)
      yearDays ??= makeDaysBackground(
        width,
        height,
        false,
        CURRENT_MONTH_OPACITY,
        repaint,
      );
      yearMonths ??= makeMonthsBackground(width, height, repaint);
      const days = yearDays.at(t);
      ctx.drawImage(yearMonths.at(t), 0, 0);
      ctx.drawImage(days, 0, 0);
    }
    paintToday(ctx, t, true);
  }

  function show(nextView) {
    view = nextView;
    menu.hidden = view !== null;
    back.hidden = view === null;
    canvas.hidden = view === null;
    paint(time.now());
  }

  if (menu) {
    document.getElementById("month").onclick = () => show("month");
    document.getElementById("year").onclick = () => show("year");
    back.onclick = () => show(null);
  }

  time.on("second", paint);
  paint(time.now());
}
