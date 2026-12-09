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

// ---------------------------------------------------------------------------
// The Rorschach blot
//
// The picture is one half of an ink blot. The fold of the paper (the "seam")
// is the RIGHT edge of the canvas. mirror.html shows the same canvas flipped
// on a second screen, so when the two screens stand side by side (this one on
// the left, the mirror on the right) their seams meet in the middle and the
// two halves make one blot.
//
// The seam is the body's spine. Every day of the month grows one lobe out of
// it: day 1 at the top, the last day of the month at the bottom. So the
// creature grows from head to feet over a month.
//
// A lobe is 24 strokes, one per hour. Each stroke has 60 ink spots, one per
// minute. A stroke starts fat at the seam and thins out as it reaches away
// from it. Now and then a spot flings a few small drops (the splatter).

// Where the spine starts and ends, as a fraction of the canvas height.
const SPINE_TOP = 0.06;
const SPINE_BOTTOM = 0.94;

// How far a lobe can reach from the seam, as a fraction of the canvas width.
const REACH = [0.2, 0.6];

// How fat a stroke is at the seam, in pixels.
const FAT = [16, 34];

// How much of the ink flicks off as small drops. 0.01 is 1% of the spots.
// Spots near the tip of a stroke flick more.
const SPLATTER = 0.01;

// How many days a month has. month is 0 for January.
function daysInMonthOf(year, month) {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

// Builds every spot of one day's lobe: 24 hours * 60 minutes = 1440 spots.
// The spots come from the date's seed, so the lobe is the same on every
// computer and after every reload.
function makeDayLobe(year, month, day, width, height) {
  const random = mulberry32(year * 1000 + dayOfYearOf(year, month, day));
  const days = daysInMonthOf(year, month);
  const along = (day - 0.5) / days; // 0 at the top of the spine, 1 at the bottom
  const spineLength = height * (SPINE_BOTTOM - SPINE_TOP);
  const spineY = height * SPINE_TOP + along * spineLength;
  const spacing = spineLength / days;

  // Lobes near the head point up and out, lobes near the feet point down and
  // out, like arms and legs. Math.PI points straight away from the seam.
  const direction = Math.PI - (along - 0.5) * 1.6 + (random() - 0.5) * 0.8;
  const reach = width * (REACH[0] + random() * (REACH[1] - REACH[0]));
  const fat = FAT[0] + random() * (FAT[1] - FAT[0]);
  const curl = (random() - 0.5) * 0.04; // makes the strokes bend like claws

  const spots = [];
  for (let hour = 0; hour < 24; hour++) {
    let x = width - random() * 6;
    let y = spineY + (random() - 0.5) * spacing * 2;
    let angle = direction + (random() - 0.5) * 0.9;
    // How fast the stroke thins out. Small numbers stay fat for long and make
    // heavy limbs. Big numbers thin out fast and make short fingers.
    const taper = 0.5 + Math.pow(random(), 0.7) * 2.5;
    const strokeFat = fat * (0.6 + random() * 0.6);

    for (let minute = 0; minute < 60; minute++) {
      const done = minute / 59; // 0 at the seam, 1 at the tip
      const r =
        1.5 + strokeFat * Math.pow(1 - done, taper) * (0.8 + random() * 0.4);
      // Each spot steps about half its own size, so the spots touch and
      // become one stroke. Fat parts walk farther, thin tips crawl.
      const stepSize = Math.max(1.2, r * 0.55) * (reach / width) * 2.2;

      const drops = [];
      if (random() < SPLATTER * (1 + done * 5)) {
        const count = 1 + Math.floor(random() * 4);
        for (let i = 0; i < count; i++) {
          const a = angle + (random() - 0.5) * 1.6;
          const d = r + 6 + random() * 45;
          drops.push(
            inkBlob(
              x + Math.cos(a) * d,
              y + Math.sin(a) * d,
              0.8 + random() * 2.6,
              random,
            ),
          );
        }
      }

      spots.push({ x, y, r, blob: inkBlob(x, y, r, random), drops });

      // Step on. The stroke wobbles, bends with the curl, and bounces off the
      // top, bottom and seam instead of leaving the paper.
      angle += (random() - 0.5) * 0.45 + curl;
      x += Math.cos(angle) * stepSize;
      y += Math.sin(angle) * stepSize;
      if (y < r || y > height - r) {
        angle = -angle;
        y = Math.min(height - r, Math.max(r, y));
      }
      if (x > width) {
        angle = Math.PI - angle;
        x = width;
      }
      if (x < width * 0.03) {
        angle = Math.PI - angle;
        x = width * 0.03;
      }
    }
  }
  return { spots, color: colorForDate(year, month, day) };
}

// Draws spots `from` up to (not including) `to`, with their drops.
function drawSpots(ctx, spots, color, from, to) {
  ctx.fillStyle = color;
  for (let i = from; i < Math.min(to, spots.length); i++) {
    drawInkBlob(ctx, spots[i].blob);
    for (const drop of spots[i].drops) drawInkBlob(ctx, drop);
  }
}

// ---------------------------------------------------------------------------
// Pooling
//
// Real ink does not stay as separate round spots: spots that are close
// together run into one puddle. To get that look, the spots are blurred (by
// shrinking the picture and growing it back, which is cheap) and then every
// pixel is made either ink or paper again. Where two spots were close, the
// blur joins them, so they come back as one shape with a soft neck between.

// How strongly spots run together. The picture is shrunk to 1/POOL_BLUR of
// its size. Bigger means more joining.
const POOL_BLUR = 10;

// How much blur counts as ink. Lower makes the puddles fatter.
const POOL_EDGE = 0.4;

// The box around some spots, with room for the blur. Kept inside the canvas.
function spotsBox(spots, width, height) {
  let left = width, top = height, right = 0, bottom = 0;
  for (const spot of spots) {
    for (const blob of [spot.blob, ...spot.drops]) {
      for (const p of blob) {
        left = Math.min(left, p.x);
        top = Math.min(top, p.y);
        right = Math.max(right, p.x);
        bottom = Math.max(bottom, p.y);
      }
    }
  }
  const pad = POOL_BLUR * 3;
  const x = Math.max(0, Math.floor(left - pad));
  const y = Math.max(0, Math.floor(top - pad));
  return {
    x,
    y,
    width: Math.max(1, Math.min(width, Math.ceil(right + pad)) - x),
    height: Math.max(1, Math.min(height, Math.ceil(bottom + pad)) - y),
  };
}

// Draws spots and pools them into one shape. Only the box around the spots is
// worked on, which saves a lot of time. Gives back the picture and where it
// goes on the canvas.
function poolSpots(spots, color, width, height) {
  const box = spotsBox(spots, width, height);
  const raw = makeCanvas(box.width, box.height);
  const rawCtx = raw.getContext("2d");
  rawCtx.translate(-box.x, -box.y);
  rawCtx.fillStyle = color;
  for (const spot of spots) drawInkBlob(rawCtx, spot.blob);

  // Blur: shrink, then grow back.
  const small = makeCanvas(
    Math.max(1, Math.ceil(box.width / POOL_BLUR)),
    Math.max(1, Math.ceil(box.height / POOL_BLUR)),
  );
  const smallCtx = small.getContext("2d");
  smallCtx.imageSmoothingQuality = "high";
  smallCtx.drawImage(raw, 0, 0, small.width, small.height);
  const pooled = makeCanvas(box.width, box.height);
  const ctx = pooled.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, 0, 0, box.width, box.height);
  freeCanvas(small);

  // Ink or paper. A narrow soft band keeps the edge smooth.
  const n = parseInt(color.slice(1), 16);
  const image = ctx.getImageData(0, 0, box.width, box.height);
  const px = image.data;
  const low = (POOL_EDGE - 0.08) * 255;
  const band = 0.16 * 255;
  for (let i = 0; i < px.length; i += 4) {
    const a = (px[i + 3] - low) / band;
    px[i] = n >> 16;
    px[i + 1] = (n >> 8) & 255;
    px[i + 2] = n & 255;
    px[i + 3] = a <= 0 ? 0 : a >= 1 ? 255 : a * 255;
  }
  ctx.putImageData(image, 0, 0);

  // The blur thins out the finest tips, so the spots themselves go back on
  // top, and the drops after them (drops never pool).
  ctx.drawImage(raw, 0, 0);
  freeCanvas(raw);
  ctx.translate(-box.x, -box.y);
  ctx.fillStyle = color;
  for (const spot of spots)
    for (const drop of spot.drops) drawInkBlob(ctx, drop);

  return { image: pooled, x: box.x, y: box.y };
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

// Lets go of a picture's memory, whether it is a canvas or a loaded image.
function letGo(image) {
  if (image.close) image.close();
  else freeCanvas(image);
}

// ---------------------------------------------------------------------------
// Today, live
//
// Today's lobe grows one spot a minute. The finished hours are pooled into
// one picture, once an hour. The spots of the current hour are still wet:
// lighter, and not pooled yet. The newest spot swells every second, like a
// drop soaking into the paper.

// How a day's ink lies on the days under it. "source-over" covers them,
// "multiply" mixes and darkens them like real inks (but many days on top of
// each other quickly turn black).
const INK_MIX = "source-over";

// A day's ink is a little see-through, so the days under it show through and
// the overlaps look darker and mixed. 1 covers completely.
const INK_OPACITY = 0.85;

function makeTodayPainter(width, height) {
  let dayKey = null;
  let lobe = null;
  let done = null; // the pooled finished hours
  let doneHours = 0;

  return function (ctx, t) {
    const key = `${t.year}-${t.month}-${t.dayOfMonth}`;
    if (key !== dayKey) {
      dayKey = key;
      lobe = makeDayLobe(t.year, t.month, t.dayOfMonth, width, height);
      doneHours = 0;
    }
    if (doneHours !== t.hour) {
      if (done) letGo(done.image);
      doneHours = t.hour;
      done = doneHours
        ? poolSpots(lobe.spots.slice(0, doneHours * 60), lobe.color, width, height)
        : null;
    }

    ctx.globalCompositeOperation = INK_MIX;
    ctx.globalAlpha = INK_OPACITY;
    if (done) ctx.drawImage(done.image, done.x, done.y);
    ctx.globalAlpha = 1;

    const first = t.hour * 60;
    const newest = first + t.minute;
    drawSpots(ctx, lobe.spots, lighten(lobe.color, 0.4), first, newest);

    // The newest spot swells from a quarter of its size to full over a minute.
    const spot = lobe.spots[newest];
    const swell = 0.25 + 0.75 * ((t.second + 1) / 60);
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.scale(swell, swell);
    ctx.translate(-spot.x, -spot.y);
    drawSpots(ctx, lobe.spots, lighten(lobe.color, 0.75), newest, newest + 1);
    ctx.restore();
    ctx.globalCompositeOperation = "source-over";
  };
}

// ---------------------------------------------------------------------------
// Working in the background
//
// Drawing old days takes a lot of work: one day is 1440 ink spots plus pooling, and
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
    SPINE_TOP,
    SPINE_BOTTOM,
    REACH,
    FAT,
    SPLATTER,
    POOL_BLUR,
    POOL_EDGE,
    INK_MIX,
    INK_OPACITY,
    dayColors,
    inkBlob,
    drawInkBlob,
    makeDayLobe,
    spotsBox,
    poolSpots,
    makeDayPicture,
    makeMonthPicture,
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
    // Gives back the saved picture as an image (or a saved value), or null.
    async load(name) {
      const blob = await ask("readonly", (s) => s.get(keyFor(name)));
      if (!blob || !(blob instanceof Blob)) return blob;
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
    // Saves a small plain value, like where a picture goes.
    saveValue(name, value) {
      if (db) ask("readwrite", (s) => s.put(value, keyFor(name)));
    },
  };
})();

// ---------------------------------------------------------------------------
// Finished days and months

// A finished day: its whole lobe, pooled. Only the box around the lobe is
// kept, so it is small.
async function makeDayPicture(year, month, day, width, height) {
  const lobe = makeDayLobe(year, month, day, width, height);
  await breathe();
  const picture = poolSpots(lobe.spots, lobe.color, width, height);
  await breathe();
  return picture;
}

// A finished day, loaded if it was saved before, otherwise drawn and saved.
async function dayPicture(year, month, day, width, height) {
  const name = `day/${year}-${month}-${day}/${width}x${height}`;
  const saved = await store.load(name + "/image");
  const at = await store.load(name + "/at");
  if (saved && at) return { image: saved, x: at.x, y: at.y };
  const picture = await makeDayPicture(year, month, day, width, height);
  store.save(name + "/image", picture.image);
  store.saveValue(name + "/at", { x: picture.x, y: picture.y });
  return picture;
}

// Draws finished days of one month onto ctx, one after another, mixing their
// inks. Stops early if the picture is not wanted any more.
async function drawDays(ctx, year, month, lastDay, width, height, stillWanted) {
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * INK_OPACITY;
  ctx.globalCompositeOperation = INK_MIX;
  for (let day = 1; day <= lastDay; day++) {
    if (!stillWanted()) break;
    const { image, x, y } = await dayPicture(year, month, day, width, height);
    ctx.drawImage(image, x, y);
    letGo(image);
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = alpha;
}

// A finished month: the whole blot half, every day of it.
async function makeMonthPicture(year, month, width, height) {
  const picture = makeCanvas(width, height);
  const ctx = picture.getContext("2d");
  await drawDays(ctx, year, month, daysInMonthOf(year, month), width, height, () => true);
  return picture;
}

async function monthPicture(year, month, width, height) {
  const name = `month/${year}-${month}/${width}x${height}`;
  let image = await store.load(name);
  if (!image) {
    image = await makeMonthPicture(year, month, width, height);
    store.save(name, image);
  }
  return image;
}

// The month before, the one in the month view, is this see-through underneath
// the new month, so the canvas is never empty on the 1st.
const LAST_MONTH_OPACITY = 0.18;

// In the year view, every earlier month lies underneath, this see-through.
const YEAR_OPACITY = 0.2;

// In the year view, each month back is this much bigger (0.025 = 2.5%), grown
// out from the middle of the seam, like ink that kept spreading through the
// paper. (Growing, not shrinking, so a month's cut-off top and bottom edges
// stay off the canvas.)
const YEAR_SPREAD = 0.025;

// In the year view, the finished days of the month being drawn have this
// opacity. Today is always fully solid.
const CURRENT_MONTH_OPACITY = 0.9;

// Where an earlier month lies in the year view. Its right edge stays on the
// seam, and the older it is the more it has spread.
function monthPlace(monthsAgo, width, height) {
  const scale = 1 + monthsAgo * YEAR_SPREAD;
  return [scale, 0, 0, scale, width * (1 - scale), (height / 2) * (1 - scale)];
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

// This month's finished days. withLastMonth = true puts the month before
// underneath, faint (the month view).
function makeDaysBackground(width, height, withLastMonth, opacity, whenDone) {
  return makeBackground(
    width,
    height,
    (t) => `${t.year}-${t.month}-${t.dayOfMonth}`,
    async (ctx, t, stillWanted) => {
      if (withLastMonth) {
        const last = new Date(Date.UTC(t.year, t.month - 1, 1));
        const image = await monthPicture(
          last.getUTCFullYear(),
          last.getUTCMonth(),
          width,
          height,
        );
        ctx.globalAlpha = LAST_MONTH_OPACITY;
        ctx.drawImage(image, 0, 0);
        letGo(image);
      }
      ctx.globalAlpha = opacity;
      await drawDays(ctx, t.year, t.month, t.dayOfMonth - 1, width, height, stillWanted);
      ctx.globalAlpha = 1;
    },
    whenDone,
  );
}

// The earlier months of this year, faint, all on the same seam (the year view).
function makeMonthsBackground(width, height, whenDone) {
  return makeBackground(
    width,
    height,
    (t) => `${t.year}-${t.month}`,
    async (ctx, t, stillWanted) => {
      ctx.globalAlpha = YEAR_OPACITY;
      ctx.globalCompositeOperation = INK_MIX;
      for (let month = 0; month < t.month; month++) {
        if (!stillWanted()) break;
        const image = await monthPicture(t.year, month, width, height);
        ctx.setTransform(...monthPlace(t.month - month, width, height));
        ctx.drawImage(image, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        letGo(image);
      }
      ctx.globalCompositeOperation = "source-over";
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
      // Year view: earlier months faint underneath, this month on top.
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
      ctx.globalCompositeOperation = INK_MIX;
      ctx.drawImage(days, 0, 0);
      ctx.globalCompositeOperation = "source-over";
    }
    paintToday(ctx, t);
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
