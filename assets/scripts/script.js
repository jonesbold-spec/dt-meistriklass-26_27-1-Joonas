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
const MONTH_SWATCH_SCALE = 0.75;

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
  const n = points.length;
  ctx.beginPath();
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
  ctx.fill();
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

// One layer is a chain of blocks. Each block is a square full of ink spots.
// The blocks come from the layer's seed, so reloading the page shows the same
// picture.
//
// To save work, each block is built only once and remembered until the seed
// changes. Every block is built full right away. While a block is the newest
// one, only its first step(t) spots are drawn. That gives exactly the same
// spots as building it bit by bit, because the random numbers come out in the
// same order.
function makeLayer(options, width, height) {
  const min = options.padding;
  const maxX = Math.max(min, width - options.size - options.padding);
  const maxY = Math.max(min, height - options.size - options.padding);
  const distance = options.size * 0.75;

  let seed = null;
  let random = null;
  let blocks = [];

  return {
    options,

    // The blocks at time t. Builds the ones that are missing.
    blocksAt(t) {
      const nextSeed = options.seed(t);
      if (nextSeed !== seed) {
        seed = nextSeed;
        random = mulberry32(seed);
        blocks = [];
      }
      const count = options.count(t);
      while (blocks.length < count) {
        const at = blocks.length
          ? nextPoint(
              blocks[blocks.length - 1],
              min,
              min,
              maxX,
              maxY,
              distance,
              random,
            )
          : { x: maxX, y: min + random() * (maxY - min), angle: -Math.PI / 2 };
        const positions = [
          {
            x: at.x + options.size / 2,
            y: at.y + options.size / 2,
            angle: -Math.PI / 2,
          },
        ];
        grow(
          positions,
          at.x,
          at.y,
          options.size,
          options.full,
          options.radius,
          random,
        );
        blocks.push({ x: at.x, y: at.y, angle: at.angle, positions });
      }
      return blocks.slice(0, count);
    },

    // Which seed the blocks of time t come from.
    seedAt(t) {
      return options.seed(t);
    },
  };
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

// Draws the newest block of a layer: only step(t) spots of it.
// When live, the block is lighter and its newest spot is lighter still.
function drawNewestBlock(ctx, layer, block, t, b, live) {
  const color = layer.options.color(t, b);
  const step = Math.min(layer.options.step(t), block.positions.length);
  if (!live) {
    drawSpots(ctx, block.positions, color, 1, step);
    return;
  }
  drawSpots(ctx, block.positions, lighten(color, 0.4), 1, step - 1);
  drawSpots(ctx, block.positions, lighten(color, 0.75), step - 1, step);
}

// A finished day is shrunk to this fraction of the canvas (0.25 = 25%).
const SWATCH_SCALE = 0.25;

// The month view keeps the swatches of this many finished days, counting back
// from today. It slides forward day by day, so the canvas never empties when
// a new month starts.
const MONTH_VIEW_DAYS = 31;

// The two layers that make up one day's picture.
function makeDayLayers(width, height) {
  const blockSize = 100;
  const shared = {
    size: blockSize,
    padding: 10,
    radius: [blockSize * 0.15, blockSize * 0.025],
    full: 60,
  };

  return [
    // Minutes of this hour.
    makeLayer(
      {
        ...shared,
        seed: (t) => t.year * 100000 + t.dayOfYear * 100 + t.hour,
        count: (t) => t.minute + 1,
        step: (t) => t.second + 1,
        color: (t) => colorForDay(t),
      },
      width,
      height,
    ),
    // Hours of this day.
    makeLayer(
      {
        ...shared,
        seed: (t) => t.year * 1000 + t.dayOfYear,
        count: (t) => t.hour + 1,
        step: (t) => t.minute + 1,
        color: (t) => colorForDay(t),
      },
      width,
      height,
    ),
  ];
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
// The finished blocks of each layer are drawn once into their own picture and
// kept. Every second only that picture and the newest block are drawn, instead
// of every spot of the day.
function makeTodayPainter(width, height) {
  const parts = makeDayLayers(width, height).map((layer) => ({
    layer,
    done: makeCanvas(width, height), // the finished blocks
    seed: null, // which seed `done` was drawn from
    drawn: 0, // how many finished blocks are in `done`
  }));

  return function (ctx, t, live) {
    for (const part of parts) {
      const { layer } = part;
      const blocks = layer.blocksAt(t);
      const finished = blocks.length - 1;
      const doneCtx = part.done.getContext("2d");

      if (part.seed !== layer.seedAt(t) || part.drawn > finished) {
        doneCtx.clearRect(0, 0, width, height);
        part.seed = layer.seedAt(t);
        part.drawn = 0;
      }
      for (; part.drawn < finished; part.drawn++) {
        const block = blocks[part.drawn];
        const color = layer.options.color(t, part.drawn);
        drawSpots(doneCtx, block.positions, color, 1, block.positions.length);
      }

      ctx.drawImage(part.done, 0, 0);
      drawNewestBlock(ctx, layer, blocks[finished], t, finished, live);
    }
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
// Drawing old days takes a lot of work: one day is about 5000 ink spots, and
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
    inkBlob,
    drawInkBlob,
    nextPoint,
    grow,
    makeLayer,
    drawSpots,
    makeDayLayers,
    drawFinishedDay,
    makeDaySwatch,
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

// One big canvas that is reused for drawing every finished day full size,
// before it is shrunk to a swatch.
let scratch = null;

// Draws a whole finished day, full size, a few blocks at a time.
async function drawFinishedDay(ctx, year, month, day, width, height) {
  const t = endOfDay(year, month, day);
  for (const layer of makeDayLayers(width, height)) {
    const blocks = layer.blocksAt(t);
    for (let b = 0; b < blocks.length; b++) {
      const positions = blocks[b].positions;
      drawSpots(ctx, positions, layer.options.color(t, b), 1, positions.length);
      await breathe();
    }
  }
}

// A finished day, drawn full size and shrunk. Its spot on the canvas is
// seeded by the date, so the swatch stays where it is on every redraw and
// every reload.
async function makeDaySwatch(year, month, day, width, height) {
  if (!scratch || scratch.width !== width || scratch.height !== height) {
    scratch = makeCanvas(width, height);
  }
  const full = scratch.getContext("2d");
  full.clearRect(0, 0, width, height);
  await drawFinishedDay(full, year, month, day, width, height);

  const small = makeCanvas(
    Math.round(width * SWATCH_SCALE),
    Math.round(height * SWATCH_SCALE),
  );
  small.getContext("2d").drawImage(scratch, 0, 0, small.width, small.height);
  return small;
}

function daySwatchSpot(year, month, day, width, height) {
  const random = mulberry32(year * 10000 + (month + 1) * 100 + day);
  const w = Math.round(width * SWATCH_SCALE);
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
  const full = makeCanvas(width, height);
  const ctx = full.getContext("2d");
  for (let day = 1; day < end.dayOfMonth; day++) {
    const spot = daySwatchSpot(year, month, day, width, height);
    const image = await daySwatch(year, month, day, width, height, false);
    ctx.drawImage(image, spot.x, spot.y);
    letGo(image);
  }
  await drawFinishedDay(ctx, year, month, end.dayOfMonth, width, height);

  const small = makeCanvas(
    Math.round(width * MONTH_SWATCH_SCALE),
    Math.round(height * MONTH_SWATCH_SCALE),
  );
  small.getContext("2d").drawImage(full, 0, 0, small.width, small.height);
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

function monthSwatchSpot(year, month, width, height) {
  const random = mulberry32(year * 100 + month + 5000000);
  const w = Math.round(width * MONTH_SWATCH_SCALE);
  const h = Math.round(height * MONTH_SWATCH_SCALE);
  return { x: random() * (width - w), y: random() * (height - h) };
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
        ctx.drawImage(image, spot.x, spot.y);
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
    document.getElementById("psychosis").onclick = () => show("month");
    document.getElementById("schizophrenia").onclick = () => show("year");
    back.onclick = () => show(null);
  }

  time.on("second", paint);
  paint(time.now());
}
