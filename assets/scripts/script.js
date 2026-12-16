const COLORS = [
  "#064B52", "#988A6F", "#CAB8A0", "#A64815",
  "#424E28", "#C96E37", "#D9B869", "#6B5422",
  "#6A7855", "#CEAE7B", "#845635", "#8A695A",
  "#3E1F1A", "#BC4E2B", "#B6BDAD", "#297C84",
];

// This file draws ink on the canvas. The ink follows the clock.
//
// You will mostly work in paintCanvas, at the bottom of this file.
// Each makeLayer({ ... }) block is one layer of ink.
// To add a layer, copy one of those blocks and change its settings.
// The functions above paintCanvas are the tools. You can change the
// numbers in them. You usually do not need to rewrite the functions.

function initPage() {
  // index.html has <canvas id="canvas">. This finds it and starts drawing.
  // The canvas width and height in index.html set how big the picture is.
  const canvas = document.getElementById("canvas");
  if (canvas) paintCanvas(canvas, TIME);
}

// Wait until the page is ready, then start.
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
// The chain grows from the block before it, the same way spots grow inside a block.
// options is the settings object you write in paintCanvas.
function makeLayer(options, width, height) {
  let blocks = [];
  let mark = null;
  let random = null;
  let colorSeed = 0;

  return {
    // Update the blocks for this moment in time.
    sync(t) {
      // When reset changes (a new hour, a new day, ...), start this layer over.
      if (options.reset(t) !== mark) {
        blocks = [];
        mark = options.reset(t);
        colorSeed = options.seed(t);
        random = mulberry32(colorSeed);
      }
      const count = options.count(t);
      const minX = options.padding;
      const minY = options.padding;
      const maxX = Math.max(minX, width - options.size - options.padding);
      const maxY = Math.max(minY, height - options.size - options.padding);
      // How far the next block sits from the previous one.
      // 0.75 means 75% of the block size. Bigger number, bigger gaps.
      const distance = options.size * 0.75;
      while (blocks.length < count) {
        const at = blocks.length
          ? nextPoint(
              blocks[blocks.length - 1],
              minX,
              minY,
              maxX,
              maxY,
              distance,
              random,
            )
          : {
              // The first block starts on the right edge.
              // Its y is a random height. Change maxX to minX to start on the left.
              // angle -Math.PI / 2 means the first step goes up.
              // 0 is right, Math.PI is left, Math.PI / 2 is down.
              x: maxX,
              y: minY + random() * (maxY - minY),
              angle: -Math.PI / 2,
            };
        const positions = [
          {
            x: at.x + options.size / 2,
            y: at.y + options.size / 2,
            angle: -Math.PI / 2,
          },
        ];
        // Old blocks are filled to `full`. The newest block only grows to `step`.
        grow(
          positions,
          at.x,
          at.y,
          options.size,
          blocks.length === count - 1 ? options.step(t) : options.full,
          options.radius,
          random,
        );
        blocks.push({ x: at.x, y: at.y, angle: at.angle, positions });
      }
      if (count > 0) {
        const current = blocks[count - 1];
        grow(
          current.positions,
          current.x,
          current.y,
          options.size,
          options.step(t),
          options.radius,
          random,
        );
      }
    },
    // Paint the blocks. The newest block and its newest spot get highlight colors.
    draw(ctx) {
      const { main, blockHighlight, stepHighlight } = options.color;
      const colorRandom = mulberry32(colorSeed);
      for (let b = 0; b < blocks.length; b++) {
        const positions = blocks[b].positions;
        const isCurrentBlock = b === blocks.length - 1;
        for (let i = 1; i < positions.length; i++) {
          const isCurrentStep = isCurrentBlock && i === positions.length - 1;
          
          const variationAmount = 5;

          ctx.fillStyle = randomizeColor(main, variationAmount, colorRandom);
          if (isCurrentBlock)
            ctx.fillStyle = randomizeColor(blockHighlight, variationAmount, colorRandom);
          if (isCurrentStep) ctx.fillStyle = stepHighlight;
          drawInkBlob(ctx, positions[i].blob);
        }
      }
    },
  };
}

function randomizeColor(rgb, variationAmount, random) {
  const parts = rgb.match(/\d+/g).map(Number);
  // Scale all channels by the same factor: lighter or darker, same hue.
  // variationAmount 10 means up to 10% lighter or darker.
  const factor = 1 + ((random() * 2 - 1) * variationAmount) / 20;
  const colors = parts.slice(0, 3).map((c) =>
    Math.round(Math.min(255, Math.max(0, c * factor))),
  );
  // Was 0.1 to 0.7. Thin dark ink over orange looks green, so keep it thicker.
  const randomTransparency = random() * 0.65 + 0.1;
  return `rgba(${colors.join(",")}, ${randomTransparency})`;
}
// This is the part to edit.
//
// t is the current time. Values you can use:
//   t.second       0 to 59
//   t.minute       0 to 59
//   t.hour         0 to 23
//   t.dayOfMonth   1 to 31
//   t.month        0 to 11. January is 0, December is 11.
//   t.unix         the time in seconds. Use this for seed.
//
// Each layer has these settings:
//   reset    when this number changes, the layer clears and starts again
//   seed     a number that stays the same until reset. Same seed, same picture.
//            Do not divide by t.minute or t.hour. They are 0 at the start, and the picture breaks.
//   count    how many blocks to show
//   step     how far the newest block has grown
//   full     how far a finished block grew. 60 matches one spot per second.
//   size     width and height of one block, in pixels
//   padding  empty space at the edge of the canvas, in pixels
//   radius   [smallest ink spot, biggest ink spot]
//   color.main            finished blocks
//   color.blockHighlight  the block that is still growing
//   color.stepHighlight   the newest ink spot
//
// Layers are drawn from first to last. The last layer is painted on top.
// To add a layer, copy a makeLayer({ ... }) block and put a comma after the one before it.
function paintCanvas(canvas, time) {
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d");
  const blockSize = 100;
  const monthSize = blockSize * 1.4;
  const layers = [
    // Minutes. One block per minute of this hour. The newest block grows with the seconds.
    makeLayer(   
      {
        reset: (t) => t.hour,
        seed: (t) => Math.floor(t.unix / (t.minute * t.hour)),
        count: (t) => t.minute + 1,
        step: (t) => t.second + 1,
        full: 60,
        size: blockSize,
        padding: 10,
        radius: [blockSize * 0.15, blockSize * 0.025],
        color: {
         main: "rgb(169, 81, 54)",
          blockHighlight: "rgb(205, 136, 117)",
          stepHighlight: "rgb(221, 191, 182)",
        },
      },
      width,
      height,
    ),
    // Hours. One block per hour of this day. The newest block grows with the minutes.
    makeLayer(
      {
        reset: (t) => t.dayOfMonth,
        seed: (t) => Math.floor(t.unix / 24),
        count: (t) => t.hour + 1,
        step: (t) => t.minute,
        full: 60,
        size: blockSize,
        padding: 10,
        radius: [blockSize * 0.17, blockSize * 0.025],
        color: {
          main: "rgb(82, 55, 39)",
          blockHighlight: "rgb(107, 73, 52)",
          stepHighlight: "rgb(130, 89, 64)",
        },
      },
      width,
      height,
    ),
    // Days. One block per day of this month. The newest block grows with the hours.
    makeLayer(
      {
        reset: (t) => t.month,
        seed: (t) => Math.floor(t.unix / t.daysInMonth),
        count: (t) => t.dayOfMonth,
        step: (t) => t.hour,
        full: 60,
        size: monthSize,
        padding: 10,
        radius: [monthSize * 0.15, monthSize * 0.025],
        color: {
          main: "rgb(30, 26, 21)",
          blockHighlight: "rgb(47, 42, 35)",
          stepHighlight: "rgb(70, 63, 57)",
        },
      },
      width,
      height,
    ),
  ];

  // Every second: update the layers, wipe the canvas, draw them again.
  function paint(t) {
    for (const layer of layers) layer.sync(t);
    ctx.clearRect(0, 0, width, height);
    for (const layer of layers) layer.draw(ctx);
  }

  time.on("second", paint);
  paint(time.now());
}
