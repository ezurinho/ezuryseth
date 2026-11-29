'use strict';

// Ambient neural field. It is presentation-only: it reads the values the
// renderer already publishes and never writes app state, settings or DOM.

(() => {
  const canvas = document.getElementById('neuralField');
  if (!canvas) return;

  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2;
  const FRAME_INTERVAL = 1000 / 30;
  const PALETTE = [
    [201, 167, 189],
    [177, 143, 167],
    [221, 197, 213],
  ];

  let reduceMotion = motionQuery.matches;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let nodes = [];
  let edges = [];
  let packets = [];
  let frameId = 0;
  let resizeTimer = 0;
  let activity = 0.2;
  let activityTarget = 0.2;
  let baseActivity = 0.2;
  let burst = 0;
  let lastMutationAt = 0;
  let lastDrawAt = 0;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function random(min, max) {
    return min + Math.random() * (max - min);
  }

  function rgba(color, alpha) {
    return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`;
  }

  function readDomActivity() {
    const cpu = clamp(Number.parseFloat(document.querySelector('#cpuLoad')?.textContent || '0') || 0, 0, 100);
    const ram = clamp(Number.parseFloat(document.querySelector('#ramBar')?.style.width || '0') || 0, 0, 100);
    const busy = document.querySelector('.is-busy') !== null;
    const quickState = document.querySelector('#quickCard')?.dataset.state;
    const logState = document.querySelector('#logState')?.dataset.state;
    let value = 0.16 + (cpu / 100) * 0.42 + (ram / 100) * 0.16;
    if (busy) value += 0.36;
    if (quickState === 'ready') value += 0.03;
    if (logState === 'busy') value += 0.1;
    baseActivity = clamp(value, 0.16, 1.05);
  }

  function nodePosition(node, time) {
    node.x = node.baseX + Math.sin(time * node.drift + node.phase) * node.rangeX;
    node.y = node.baseY + Math.cos(time * node.drift * 0.83 + node.phase) * node.rangeY;
  }

  function rebuild() {
    const count = clamp(Math.round((width * height) / 34000), 24, 54);
    nodes = Array.from({ length: count }, (_, index) => ({
      baseX: random(0.04, 0.96) * width,
      baseY: random(0.05, 0.95) * height,
      x: 0,
      y: 0,
      radius: random(0.6, 1.7),
      phase: random(0, TAU),
      drift: random(0.07, 0.22),
      rangeX: random(3, 14),
      rangeY: random(3, 14),
      color: PALETTE[index % PALETTE.length],
      twinkle: random(0.5, 1.7),
      spark: Math.random() < 0.18,
    }));

    const keys = new Set();
    const maxDistance = clamp(width * 0.14, 130, 210);
    edges = [];

    for (let index = 0; index < nodes.length; index += 1) {
      const origin = nodes[index];
      const nearest = nodes
        .map((node, candidate) => ({
          candidate,
          distance: Math.hypot(node.baseX - origin.baseX, node.baseY - origin.baseY),
        }))
        .filter((entry) => entry.candidate !== index && entry.distance < maxDistance)
        .sort((left, right) => left.distance - right.distance)
        .slice(0, 3);

      for (const entry of nearest) {
        const a = Math.min(index, entry.candidate);
        const b = Math.max(index, entry.candidate);
        const key = `${a}:${b}`;
        if (keys.has(key)) continue;
        keys.add(key);
        edges.push({
          a,
          b,
          phase: random(0, TAU),
          tone: PALETTE[(a + b) % PALETTE.length],
        });
      }
    }

    packets = [];
  }

  function spawnPackets(count) {
    if (!edges.length) return;
    for (let index = 0; index < count; index += 1) {
      const edge = edges[Math.floor(Math.random() * edges.length)];
      packets.push({
        edge,
        t: random(0, 0.12),
        speed: random(0.005, 0.012),
        size: random(0.8, 1.8),
      });
    }
    if (packets.length > 36) packets.splice(0, packets.length - 36);
  }

  function draw(now) {
    if (!width || !height) return;

    const time = now / 1000;
    ctx.clearRect(0, 0, width, height);

    activity += (activityTarget - activity) * 0.035;
    activityTarget += (baseActivity - activityTarget) * 0.0015;
    burst *= 0.975;

    const energy = clamp(activity + burst * 0.55, 0, 1.4);
    const nodeTime = reduceMotion ? 0 : time;

    for (const node of nodes) nodePosition(node, nodeTime);

    ctx.lineWidth = 0.55;
    for (const edge of edges) {
      const a = nodes[edge.a];
      const b = nodes[edge.b];
      const shimmer = 0.5 + 0.5 * Math.sin(time * 1.4 + edge.phase);
      const alpha = 0.034 + energy * 0.065 + shimmer * 0.012;
      ctx.strokeStyle = rgba(edge.tone, alpha);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    for (let index = packets.length - 1; index >= 0; index -= 1) {
      const packet = packets[index];
      if (!reduceMotion) packet.t += packet.speed * (0.55 + activity);
      if (packet.t > 1) {
        packets.splice(index, 1);
        continue;
      }
      const a = nodes[packet.edge.a];
      const b = nodes[packet.edge.b];
      const x = a.x + (b.x - a.x) * packet.t;
      const y = a.y + (b.y - a.y) * packet.t;
      ctx.fillStyle = rgba(packet.edge.tone, 0.14 + energy * 0.2);
      ctx.beginPath();
      ctx.arc(x, y, packet.size + burst * 0.7, 0, TAU);
      ctx.fill();
    }

    for (const node of nodes) {
      const twinkle = 0.5 + 0.5 * Math.sin(time * node.twinkle + node.phase);
      const radius = node.radius + energy * 0.8;
      const alpha = 0.12 + energy * 0.26 + twinkle * 0.07;

      ctx.fillStyle = rgba(node.color, alpha * 0.14);
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius * 2.6, 0, TAU);
      ctx.fill();

      ctx.fillStyle = rgba(node.color, alpha);
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius, 0, TAU);
      ctx.fill();

      if (node.spark && burst > 0.04) {
        const sparkle = 1.8 + burst * 3.2;
        ctx.strokeStyle = rgba(node.color, 0.07 + burst * 0.14);
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(node.x - sparkle, node.y);
        ctx.lineTo(node.x + sparkle, node.y);
        ctx.moveTo(node.x, node.y - sparkle);
        ctx.lineTo(node.x, node.y + sparkle);
        ctx.stroke();
      }
    }
  }

  function frame(now) {
    frameId = 0;
    if (document.visibilityState === 'hidden') return;
    if (now - lastDrawAt < FRAME_INTERVAL) {
      frameId = window.requestAnimationFrame(frame);
      return;
    }
    lastDrawAt = now;
    draw(now);
    if (!reduceMotion) frameId = window.requestAnimationFrame(frame);
  }

  function ensureFrame() {
    if (reduceMotion || frameId) return;
    frameId = window.requestAnimationFrame(frame);
  }

  function observeActivity() {
    const now = performance.now();
    if (now - lastMutationAt < 140) return;
    lastMutationAt = now;
    readDomActivity();
    activityTarget = Math.max(activityTarget, baseActivity + 0.1);
    burst = Math.min(1.25, burst + 0.3 + baseActivity * 0.18);
    spawnPackets(2 + Math.round(baseActivity * 3));
    if (reduceMotion) draw(now);
    else ensureFrame();
  }

  function resize() {
    width = Math.max(320, window.innerWidth);
    height = Math.max(320, window.innerHeight);
    dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rebuild();
    readDomActivity();
    activity = baseActivity;
    activityTarget = baseActivity;
    draw(performance.now());
  }

  function handleMotionChange() {
    reduceMotion = motionQuery.matches;
    if (reduceMotion) {
      if (frameId) window.cancelAnimationFrame(frameId);
      frameId = 0;
      draw(performance.now());
      return;
    }
    ensureFrame();
  }

  function handleVisibility() {
    if (document.visibilityState === 'hidden') {
      if (frameId) window.cancelAnimationFrame(frameId);
      frameId = 0;
      return;
    }
    observeActivity();
    ensureFrame();
  }

  const observer = new MutationObserver(observeActivity);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'data-state', 'aria-checked'],
  });

  if (motionQuery.addEventListener) motionQuery.addEventListener('change', handleMotionChange);
  else motionQuery.addListener(handleMotionChange);

  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 120);
  });
  document.addEventListener('visibilitychange', handleVisibility);

  window.addEventListener('beforeunload', () => {
    observer.disconnect();
    if (frameId) window.cancelAnimationFrame(frameId);
    window.clearTimeout(resizeTimer);
  });

  resize();
  observeActivity();
  if (!reduceMotion) ensureFrame();
})();
