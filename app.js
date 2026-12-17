/* ==========================================================================
   归途 NIGHTLINE — interaction, scroll direction & sound
   ========================================================================== */

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const pad2 = (number) => String(number).padStart(2, "0");
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

const root = document.documentElement;
const body = document.body;

const state = {
  dread: 0,
  inside: false,
  scarePlayed: false,
  scareActive: false,
  replaying: false,
  camera: "front",
  rearSeen: false,
  seat: "right",
  route: 0,
  reduced: motionQuery.matches,
  startedAt: Date.now(),
  awaySince: 0,
  awayTitle: false,
  visits: 1,
  chosenPlan: null,
};

/* --------------------------------------------------------------------------
   Elements
   -------------------------------------------------------------------------- */
const grain = $("#grain");
const vignette = $("#vignette");
const scanlines = $("#scanlines");
const whisper = $("#whisper");
const toast = $("#toast");
const journeyFill = $("#journeyFill");
const journeyCar = $("#journeyCar");
const distanceText = $("#distanceText");
const soundToggle = $("#soundToggle");
const soundLabel = $("#soundLabel");
const heroRadio = $("#heroRadio");
const heroRadioLabel = $("#heroRadioLabel");
const visitCount = $("#visitCount");

const heroMap = $("#heroMap");
const heroRoute = $("#heroRoute");
const heroRouteUnder = $("#heroRouteUnder");
const heroRouteDash = $("#heroRouteDash");
const heroCar = $("#heroCar");
const heroDest = $("#heroDest");
const etaTime = $("#etaTime");
const etaDelta = $("#etaDelta");
const driverNote = $("#driverNote");
const routeButtons = $$(".route-pick");

const profileCard = $("#profileCard");
const seatValue = $("#seatValue");
const seatNote = $("#seatNote");
const seatPerson = $("#seatPerson");
const seatButtons = $$("[data-seat-btn]");

const camShell = $("#cabinShell");
const camStage = $("#camStage");
const camTabs = $$(".cam-tab");
const camLabel = $("#camLabel");
const camMotion = $("#camMotion");
const camCaption = $("#camCaption");
const camClock = $("#camClock");
const camHudClock = $("#camHudClock");
const camStatic = $("#camStatic");

const livesCount = $("#livesCount");
const withUs = $("#withUs");
const screenNote = $("#screenNote");

const voicePrompt = $("#voicePrompt");
const replayClock = $("#replayClock");
const replayDistance = $("#replayDistance");
const replayUnit = $("#replayUnit");
const replayNote = $("#replayNote");
const tripLog = $("#tripLog");
const logLines = $$(".log-line", tripLog);

const loopCount = $("#loopCount");
const loopSub = $("#loopSub");
const loopEta = $("#loopEta");
const loopStamp = $("#loopStamp");
const loopMapWrap = $("#loopMapWrap");
const loopPath = $("#loopTrace");
const loopBase = $("#loopBase");
const loopCar = $("#loopCar");

const arrivalCopy = $("#arrivalCopy");
const arrivalHeadline = $("#arrivalHeadline");
const arrivalSub = $("#arrivalSub");
const behindRow = $("#behindRow");
const behindValue = $("#behindValue");
const goUp = $("#goUp");
const stayBtn = $("#stayBtn");
const replayBtn = $("#replayBtn");
const homeBtn = $("#homeBtn");
const footerTop = $("#footerTop");

const scare = $("#scare");
const scareArtwork = $("#scare > svg");
const scareSkip = $("#scareSkip");

const planButtons = $$(".js-plan");

/* --------------------------------------------------------------------------
   Text and colour helpers
   -------------------------------------------------------------------------- */
function hexToRgb(hex) {
  let value = hex.replace("#", "");
  if (value.length === 3) value = [...value].map((char) => char + char).join("");
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function mixColor(from, to, amount) {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const parts = a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount));
  return `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`;
}

function setText(element, value) {
  if (element.textContent !== value) {
    element.textContent = value;
    return true;
  }
  return false;
}

function swapText(element, value) {
  if (!setText(element, value)) return false;
  if (!state.reduced && element.animate) {
    element.animate(
      [
        { opacity: 0.12, filter: "blur(3px)", translate: "0 3px" },
        { opacity: 1, filter: "blur(0)", translate: "0 0" },
      ],
      { duration: 330, easing: "cubic-bezier(.2,.7,.2,1)" },
    );
  }
  return true;
}

function pickThreshold(steps, value) {
  let result = steps[0][1];
  for (const [threshold, text] of steps) {
    if (value >= threshold) result = text;
    else break;
  }
  return result;
}

function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hh = Math.floor(seconds / 3600);
  const mm = Math.floor((seconds % 3600) / 60);
  const ss = seconds % 60;
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`;
}

function formatMinutes(totalMinutes) {
  const minutes = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

function formatTimeOfDay(totalSeconds) {
  const seconds = ((Math.floor(totalSeconds) % 86400) + 86400) % 86400;
  return `${pad2(Math.floor(seconds / 3600))}:${pad2(Math.floor((seconds % 3600) / 60))}:${pad2(seconds % 60)}`;
}

let toastTimer = 0;
function showToast(message, duration = 3300) {
  toast.textContent = message;
  toast.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-on"), duration);
}

/* --------------------------------------------------------------------------
   Night radio — generated with Web Audio
   -------------------------------------------------------------------------- */
class NightAudio {
  constructor() {
    this.ctx = null;
    this.nodes = null;
    this.on = false;
    this.dread = 0;
    this.inside = false;
    this.pulseTimer = 0;
    this.closeTimer = 0;
  }

  async toggle() {
    if (this.on) {
      this.stop();
      return false;
    }
    await this.start();
    return true;
  }

  async start() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error("Web Audio is not available in this browser.");
    clearTimeout(this.closeTimer);
    if (!this.ctx) {
      this.ctx = new AudioContextClass();
      this.build();
      this.pulseTimer = window.setInterval(() => this.pulse(), 960);
    }
    await this.ctx.resume();
    this.on = true;
    const now = this.ctx.currentTime;
    this.nodes.master.gain.cancelScheduledValues(now);
    this.nodes.master.gain.setTargetAtTime(0.7, now, 0.22);
    this.update(this.dread, this.inside);
  }

  stop() {
    if (!this.ctx || !this.nodes) return;
    const context = this.ctx;
    const master = this.nodes.master;
    this.on = false;
    window.clearInterval(this.pulseTimer);
    this.pulseTimer = 0;
    try {
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(0.0001, context.currentTime, 0.06);
    } catch {
      // The context may already be closing; the timer below is still safe.
    }
    this.closeTimer = window.setTimeout(() => {
      if (this.on || this.ctx !== context) return;
      context.close().catch(() => {});
      this.ctx = null;
      this.nodes = null;
    }, 280);
  }

  build() {
    const ctx = this.ctx;
    const master = ctx.createGain();
    master.gain.value = 0.0001;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 20;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.006;
    compressor.release.value = 0.3;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    /* Warm night-radio pad, tuned to an open D chord. */
    const padGain = ctx.createGain();
    padGain.gain.value = 0.065;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.value = 1700;
    padFilter.Q.value = 0.4;
    padGain.connect(padFilter);
    padFilter.connect(master);
    const pads = [];
    [
      { frequency: 146.83, type: "sine", gain: 0.48 },
      { frequency: 220.0, type: "triangle", gain: 0.25 },
      { frequency: 293.66, type: "triangle", gain: 0.18 },
      { frequency: 369.99, type: "sine", gain: 0.11 },
    ].forEach((voice) => {
      const oscillator = ctx.createOscillator();
      oscillator.type = voice.type;
      oscillator.frequency.value = voice.frequency;
      const gain = ctx.createGain();
      gain.gain.value = voice.gain;
      oscillator.connect(gain);
      gain.connect(padGain);
      oscillator.start();
      pads.push(oscillator);
    });
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 190;
    lfo.connect(lfoGain);
    lfoGain.connect(padFilter.frequency);
    lfo.start();

    /* Low engine-room drone. */
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.0001;
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = "lowpass";
    droneFilter.frequency.value = 115;
    droneGain.connect(master);
    droneFilter.connect(droneGain);
    [36.71, 55.0, 73.42].forEach((frequency) => {
      const oscillator = ctx.createOscillator();
      oscillator.type = "sawtooth";
      oscillator.frequency.value = frequency;
      oscillator.connect(droneFilter);
      oscillator.start();
    });

    /* Road noise bed. */
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let index = 0; index < noiseData.length; index += 1) {
      noiseData[index] = Math.random() * 2 - 1;
    }
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = 520;
    noiseFilter.Q.value = 0.5;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.0001;
    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);
    noiseSource.start();

    this.nodes = {
      master,
      padGain,
      padFilter,
      pads,
      droneGain,
      noiseGain,
      noiseFilter,
      noiseBuffer,
      compressor,
    };
  }

  update(dread, inside) {
    this.dread = dread;
    this.inside = inside;
    if (!this.ctx || !this.nodes || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const nodes = this.nodes;
    nodes.padGain.gain.setTargetAtTime(clamp(0.07 - dread * 0.05, 0.018, 0.07), now, 0.65);
    nodes.padFilter.frequency.setTargetAtTime(1700 - clamp(dread) * 1120, now, 0.7);
    nodes.pads.forEach((oscillator, index) => {
      const drift = [-8, 11, -23, 29][index] * clamp(dread) * 1.5;
      oscillator.detune.setTargetAtTime(drift, now, 0.8);
    });
    const droneLevel = Math.pow(clamp((dread - 0.24) / 0.76), 1.45) * 0.185;
    nodes.droneGain.gain.setTargetAtTime(Math.max(0.0001, droneLevel), now, 0.8);
    const roadLevel = clamp((dread - 0.38) / 0.62) * 0.06 + (inside ? 0.035 : 0);
    nodes.noiseGain.gain.setTargetAtTime(Math.max(0.0001, roadLevel), now, 0.8);
    nodes.noiseFilter.frequency.setTargetAtTime(520 - clamp(dread) * 250, now, 0.8);
  }

  pulse() {
    if (!this.ctx || !this.on || this.ctx.state !== "running") return;
    if (this.dread > 0.62 || this.inside) {
      const now = this.ctx.currentTime;
      const strength = clamp((this.dread - 0.55) / 0.45);
      this.thump(now, 0.035 + 0.07 * strength);
      this.thump(now + 0.21, 0.022 + 0.048 * strength);
    }
  }

  thump(when, volume) {
    if (!this.ctx || !this.nodes) return;
    const oscillator = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(68, when);
    oscillator.frequency.exponentialRampToValueAtTime(37, when + 0.2);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(volume, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.33);
    oscillator.connect(gain);
    gain.connect(this.nodes.master);
    oscillator.start(when);
    oscillator.stop(when + 0.36);
  }

  blip(high = true) {
    if (!this.ctx || !this.on || !this.nodes || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const oscillator = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(high ? 660 : 520, now);
    oscillator.frequency.exponentialRampToValueAtTime(high ? 880 : 430, now + 0.07);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.024, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    oscillator.connect(gain);
    gain.connect(this.nodes.master);
    oscillator.start(now);
    oscillator.stop(now + 0.14);
  }

  cameraBurst(name) {
    if (!this.ctx || !this.on || !this.nodes || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.nodes.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = name === "rear" ? 1900 : 1300;
    filter.Q.value = 0.7;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(name === "rear" ? 0.075 : 0.05, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.nodes.master);
    source.start(now);
    source.stop(now + 0.38);
    if (name === "rear") this.thump(now + 0.06, 0.055);
  }

  whisper() {
    if (!this.ctx || !this.on || !this.nodes || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.nodes.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.linearRampToValueAtTime(3100, now + 1.2);
    filter.Q.value = 3.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.037, now + 0.4);
    gain.gain.linearRampToValueAtTime(0.02, now + 1.1);
    gain.gain.linearRampToValueAtTime(0.0001, now + 1.9);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.nodes.master);
    source.start(now);
    source.stop(now + 2);
  }

  scream() {
    if (!this.ctx || !this.on || !this.nodes || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let index = 0; index < curve.length; index += 1) {
      curve[index] = Math.tanh((index / 512 - 1) * 10);
    }
    shaper.curve = curve;
    const screamGain = this.ctx.createGain();
    screamGain.gain.setValueAtTime(0.0001, now);
    screamGain.gain.linearRampToValueAtTime(0.34, now + 0.018);
    screamGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.38);
    shaper.connect(screamGain);
    screamGain.connect(this.nodes.master);
    [587, 622, 880, 1244, 1760].forEach((frequency) => {
      const oscillator = this.ctx.createOscillator();
      oscillator.type = "sawtooth";
      oscillator.frequency.setValueAtTime(frequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.42, now + 1.25);
      oscillator.connect(shaper);
      oscillator.start(now);
      oscillator.stop(now + 1.4);
    });
    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.nodes.noiseBuffer;
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = "highpass";
    noiseFilter.frequency.value = 600;
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.22, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.nodes.master);
    noiseSource.start(now);
    noiseSource.stop(now + 1.2);
    this.thump(now + 0.02, 0.2);
  }
}

const nightAudio = new NightAudio();

function syncAudioUI() {
  const on = nightAudio.on;
  soundToggle.classList.toggle("is-on", on);
  soundToggle.setAttribute("aria-pressed", String(on));
  soundLabel.textContent = on ? "夜间电台 · 开" : "夜间电台 · 关";
  heroRadio.classList.toggle("is-on", on);
  heroRadio.setAttribute("aria-pressed", String(on));
  heroRadioLabel.textContent = on ? "关闭夜间电台" : "打开夜间电台";
  $$(".eq").forEach((element) => element.classList.toggle("is-on", on));
}

let audioBusy = false;
async function handleAudioToggle() {
  if (audioBusy) return;
  audioBusy = true;
  try {
    const on = await nightAudio.toggle();
    syncAudioUI();
    if (on) {
      nightAudio.blip(true);
      showToast("夜间电台已开启。建议佩戴耳机。");
    } else {
      showToast("夜间电台已关闭。");
    }
  } catch {
    syncAudioUI();
    showToast("当前浏览器没有可用的音频输出。");
  } finally {
    audioBusy = false;
  }
}
[soundToggle, heroRadio].forEach((button) => button.addEventListener("click", handleAudioToggle));

/* --------------------------------------------------------------------------
   Map & route selector
   -------------------------------------------------------------------------- */
const routes = [
  {
    d: "M156 402 L156 330 Q156 312 174 312 L334 312 Q352 312 352 294 L352 212 Q352 194 370 194 L478 194 Q496 194 496 176 L496 126",
    eta: "23:47",
    delta: "比平时快 2 分钟",
    driver: "已为你避开 4 个红灯",
    dest: "回家",
  },
  {
    d: "M156 402 L98 402 Q80 402 80 384 L80 144 Q80 126 98 126 L496 126",
    eta: "23:49",
    delta: "安静，但会绕远一点",
    driver: "已为你避开所有熟人",
    dest: "回家",
  },
  {
    d: "M156 402 L156 144 Q156 126 174 126 L334 126 Q352 126 352 144 L352 176 Q352 194 370 194 L478 194 Q496 194 496 176 L496 126",
    eta: "— —",
    delta: "正在重新计算…",
    driver: "这条路，你今晚已经走过 41 次",
    dest: "回去",
  },
];

function placeHeroCar() {
  const length = heroRoute.getTotalLength();
  const point = heroRoute.getPointAtLength(length * 0.43);
  const ahead = heroRoute.getPointAtLength(Math.min(length, length * 0.43 + 2));
  const angle = (Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180) / Math.PI;
  heroCar.setAttribute("transform", `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)}) rotate(${angle.toFixed(2)})`);
}

function setRoute(index, fromUser = false) {
  if (index < 0 || index >= routes.length) return;
  const route = routes[index];
  state.route = index;
  [heroRouteUnder, heroRoute, heroRouteDash].forEach((element) => element.setAttribute("d", route.d));
  routeButtons.forEach((button) => {
    const active = Number(button.dataset.route) === index;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  swapText(etaTime, route.eta);
  swapText(etaDelta, route.delta);
  swapText(driverNote, route.driver);
  swapText(heroDest, route.dest);
  placeHeroCar();
  if (fromUser) {
    heroMap.classList.remove("is-switching");
    void heroMap.getBoundingClientRect();
    heroMap.classList.add("is-switching");
    window.setTimeout(() => heroMap.classList.remove("is-switching"), 240);
    nightAudio.blip(index !== 2);
    if (index === 2) showToast("已切换到「平时那条」。这条路线不需要重新认识你。");
  }
}
routeButtons.forEach((button) => button.addEventListener("click", () => setRoute(Number(button.dataset.route), true)));

/* --------------------------------------------------------------------------
   Rear seat picker
   -------------------------------------------------------------------------- */
function setSeat(side, fromUser = false) {
  state.seat = side;
  profileCard.dataset.seat = side;
  seatButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.seatBtn === side)));
  seatValue.textContent = side === "left" ? "后排左侧" : "后排右侧";
  seatNote.textContent = side === "left" ? "已记住。但左侧已经有人了。" : "已记住。下次不用再选。";
  seatPerson.setAttribute("transform", side === "left" ? "translate(115 0)" : "translate(238 0)");
  if (fromUser) {
    nightAudio.blip(side === "right");
    showToast(side === "left" ? "已为你调整到左侧。请确认旁边是谁。" : "已坐回右侧。那里一直给你留着。");
  }
}
seatButtons.forEach((button) => button.addEventListener("click", () => setSeat(button.dataset.seatBtn, true)));

/* --------------------------------------------------------------------------
   Cabin cameras
   -------------------------------------------------------------------------- */
const cameraInfo = {
  front: {
    label: "CAM 01 · 前挡风",
    slot: "front",
    motion: "前方畅通",
    danger: false,
    caption: "前路畅通。目前车内只有你一名乘客。",
  },
  driver: {
    label: "CAM 02 · 驾驶座",
    slot: "driver",
    motion: "座椅压力 0 kg",
    danger: true,
    caption: "驾驶座传感器读数：0 kg。方向盘正在自己转动。",
  },
  rear: {
    label: "CAM 03 · 后排",
    slot: "rear",
    motion: "检测到呼吸 2 人",
    danger: true,
    caption: "后排影像已连接。已购票 1 人，检测到 2 人。请以影像为准。",
  },
};
const viewOrder = ["front", "driver", "rear"];
let camBurstTimer = 0;

function setCamera(name, fromUser = false) {
  if (!cameraInfo[name]) return;
  const info = cameraInfo[name];
  state.camera = name;
  camStage.dataset.cam = name;
  $$(".cam-view", camStage).forEach((view) => {
    view.hidden = view.dataset.view !== name;
  });
  camTabs.forEach((button) => {
    const active = button.dataset.camBtn === name;
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  camLabel.textContent = info.label;
  camMotion.textContent = info.motion;
  camMotion.classList.toggle("is-danger", info.danger);
  camCaption.textContent = info.caption;
  if (fromUser) {
    clearTimeout(camBurstTimer);
    camStage.classList.remove("is-burst");
    void camStage.offsetWidth;
    camStage.classList.add("is-burst");
    camBurstTimer = window.setTimeout(() => camStage.classList.remove("is-burst"), 620);
    nightAudio.cameraBurst(name);
    if (name === "rear" && !state.rearSeen) {
      state.rearSeen = true;
      showToast("后排影像已连接。请以画面为准。");
    }
  }
}

camTabs.forEach((button) => {
  button.addEventListener("click", () => setCamera(button.dataset.camBtn, true));
});

$('[role="tablist"]', camShell).addEventListener("keydown", (event) => {
  const key = event.key;
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
  event.preventDefault();
  const focusedTab = document.activeElement?.dataset?.camBtn || state.camera;
  let index = viewOrder.indexOf(focusedTab);
  if (key === "ArrowRight") index = (index + 1) % viewOrder.length;
  if (key === "ArrowLeft") index = (index + viewOrder.length - 1) % viewOrder.length;
  if (key === "Home") index = 0;
  if (key === "End") index = viewOrder.length - 1;
  const next = viewOrder[index];
  setCamera(next, true);
  $(`#cam-tab-${next}`).focus();
});

function paintCameraStatic() {
  const context = camStatic.getContext("2d");
  const image = context.createImageData(camStatic.width, camStatic.height);
  for (let index = 0; index < image.data.length; index += 4) {
    const value = Math.random() * 255;
    image.data[index] = value;
    image.data[index + 1] = value;
    image.data[index + 2] = value;
    image.data[index + 3] = 255;
  }
  context.putImageData(image, 0, 0);
}

/* --------------------------------------------------------------------------
   Arrival copy, trip replay and the loop
   -------------------------------------------------------------------------- */
const voiceSteps = [
  [0, "前方沿江大道，请直行。"],
  [0.12, "已为你避开最后一个路口。"],
  [0.24, "正在重新规划路线。"],
  [0.35, "新路线已生成。"],
  [0.44, "目的地已更改。"],
  [0.5, "新目的地：后排。"],
  [0.61, "请不要看驾驶座。"],
  [0.72, "后排乘客说，慢一点。"],
  [0.82, "后排乘客说：再绕一会儿。"],
  [0.91, "您已到达。请下车。"],
];
const replayNoteSteps = [
  [0, "正在回放你的第 41 次行程。"],
  [0.2, "这一次，路线没有变。"],
  [0.45, "回放速度已由后排乘客调整。"],
  [0.7, "你正在看的，是实时画面。"],
  [0.88, "没有第 42 次。"],
];
const loopSteps = [
  [0, "还有 80 米。"],
  [0.22, "刚才也是 80 米。"],
  [0.4, "这条路，你已经绕了 41 分钟。"],
  [0.58, "后排乘客说，想再待一会儿。"],
  [0.76, "它不想让你上楼。"],
  [0.88, "你已到达。请下车。"],
];
const arrivalSteps = [
  [0, "你已到达。", "请带好随身物品，确认后排没有落下东西。"],
  [0.22, "司机已经离开。", "他没有和你道别。"],
  [0.42, "后座乘客也下车了。", "你听见了关车门的声音。"],
  [0.6, "现在，上楼吧。", "门已经为你打开了。"],
  [0.7, "别回头。", "它就在你身后。"],
];

function getMetric(id) {
  return metricById.get(id);
}

function progressOf(id) {
  const metric = getMetric(id);
  return clamp((window.scrollY - metric.top) / (metric.height - window.innerHeight));
}

function updateReplay() {
  const progress = progressOf("descent");
  const minutes = 23 * 60 + 34 + progress * 250;
  swapText(replayClock, formatMinutes(minutes));
  const distance = progress < 0.95 ? 3.8 - 3.7 * (progress / 0.95) : 0;
  swapText(replayDistance, distance.toFixed(1));
  swapText(replayUnit, "km");
  swapText(voicePrompt, pickThreshold(voiceSteps, progress));
  swapText(replayNote, pickThreshold(replayNoteSteps, progress));
  logLines.forEach((line) => {
    const active = progress >= Number(line.dataset.at);
    if (line.classList.contains("is-on") !== active) line.classList.toggle("is-on", active);
  });
}

let loopLength = 0;
let lastLoopCarKey = "";
function updateLoop() {
  const progress = progressOf("loop");
  const laps = Math.min(6, 1 + Math.floor(progress * 5));
  swapText(loopCount, `第 ${laps} 圈`);
  swapText(loopSub, pickThreshold(loopSteps, progress));
  loopSub.classList.toggle("is-danger", progress >= 0.88);
  loopEta.classList.toggle("is-wrong", progress > 0.62);
  swapText(loopStamp, progress >= 0.88 ? "已到达" : "距家 80 m");
  loopMapWrap.classList.toggle("is-arrived", progress >= 0.88);

  if (!loopLength) {
    loopLength = loopPath.getTotalLength();
    loopBase.setAttribute("d", loopPath.getAttribute("d"));
  }
  const fraction = (progress * 5) % 1;
  const distanceAlong = loopLength * fraction;
  const point = loopPath.getPointAtLength(distanceAlong);
  const ahead = loopPath.getPointAtLength((distanceAlong + 3) % loopLength);
  const angle = (Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180) / Math.PI;
  const key = `${point.x.toFixed(1)}:${point.y.toFixed(1)}:${angle.toFixed(1)}:${fraction.toFixed(3)}`;
  if (key !== lastLoopCarKey) {
    lastLoopCarKey = key;
    loopCar.setAttribute("transform", `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)}) rotate(${angle.toFixed(2)})`);
    loopPath.style.strokeDasharray = `${loopLength}`;
    loopPath.style.strokeDashoffset = `${loopLength * (1 - fraction)}`;
  }
}

function arrivalCopyFor(progress) {
  let result = arrivalSteps[0];
  for (const step of arrivalSteps) {
    if (progress >= step[0]) result = step;
    else break;
  }
  return result;
}

function updateArrival() {
  const progress = progressOf("arrival");
  if (state.inside) return;
  const [, headline, subtitle] = arrivalCopyFor(progress);
  swapText(arrivalHeadline, headline);
  swapText(arrivalSub, subtitle);

  const showBehind = progress > 0.52;
  const danger = progress > 0.68;
  behindRow.classList.toggle("is-visible", showBehind);
  behindRow.classList.toggle("is-danger", danger);
  setText(behindValue, danger ? "1 人" : "已关好");

  if (!state.scarePlayed && !state.scareActive && !state.replaying && progress >= 0.77) {
    triggerScare();
  }
}

/* --------------------------------------------------------------------------
   Jumpscare & reset
   -------------------------------------------------------------------------- */
let scareTimer = 0;

function syncScareArtwork() {
  // Keep the full cap-to-collar portrait on wide screens, but let it fill
  // the full height on phones where a "meet" fit would leave a tiny box.
  scareArtwork.setAttribute("preserveAspectRatio", window.innerHeight > window.innerWidth ? "xMidYMid slice" : "xMidYMid meet");
}

function triggerScare() {
  if (state.inside || state.scarePlayed || state.scareActive) return;
  state.scarePlayed = true;
  state.scareActive = true;
  syncScareArtwork();
  root.classList.add("is-scare");
  body.classList.add("is-scare");
  scare.classList.add("is-on");
  scare.setAttribute("aria-hidden", "false");
  nightAudio.scream();
  clearTimeout(scareTimer);
  scareTimer = window.setTimeout(finishScare, state.reduced ? 850 : 1400);
  if (goUp) goUp.blur();
}

function finishScare() {
  if (!state.scareActive) return;
  state.scareActive = false;
  clearTimeout(scareTimer);
  root.classList.remove("is-scare");
  body.classList.remove("is-scare");
  scare.classList.remove("is-on");
  scare.setAttribute("aria-hidden", "true");
  state.inside = true;
  body.classList.add("inside");
  updateFrame();
  window.setTimeout(() => replayBtn.focus({ preventScroll: true }), 120);
}

function restartTrip() {
  if (state.scareActive) {
    state.scareActive = false;
    clearTimeout(scareTimer);
  }
  state.inside = false;
  state.scarePlayed = false;
  state.replaying = true;
  state.startedAt = Date.now();
  root.classList.remove("is-scare");
  body.classList.remove("is-scare", "inside");
  scare.classList.remove("is-on");
  scare.setAttribute("aria-hidden", "true");
  behindRow.classList.remove("is-visible", "is-danger");
  setText(behindValue, "—");
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  updateFrame();
  state.replaying = false;
  updateFrame();
  showToast("已重新出发。这一次，你可以试着记住路。");
}

goUp.addEventListener("click", () => triggerScare());
stayBtn.addEventListener("click", () => {
  const loopMetric = getMetric("loop");
  const loopStart = loopMetric.top + (loopMetric.height - window.innerHeight) * 0.08;
  showToast("又绕了一圈。");
  nightAudio.blip(false);
  window.scrollTo({ top: loopStart, behavior: state.reduced ? "auto" : "smooth" });
});
replayBtn.addEventListener("click", restartTrip);
homeBtn.addEventListener("click", restartTrip);
footerTop.addEventListener("click", restartTrip);
scareSkip.addEventListener("click", finishScare);
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.scareActive) {
    event.preventDefault();
    finishScare();
  }
});

/* --------------------------------------------------------------------------
   Plan buttons
   -------------------------------------------------------------------------- */
const planMessages = [
  "已为你选择「独行」。车里真的只有你。",
  "已为你选择「同路」。后排右侧已有人。",
  "已为你选择「留下」。请坐稳。",
];
let planTimer = 0;
planButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const index = Number(button.dataset.plan);
    state.chosenPlan = index;
    showToast(planMessages[index] ?? planMessages[0], 3800);
    nightAudio.blip(index !== 2);
    clearTimeout(planTimer);
    planTimer = window.setTimeout(() => {
      const metric = getMetric("descent");
      window.scrollTo({ top: metric.top + 2, behavior: state.reduced ? "auto" : "smooth" });
    }, 520);
  });
});

/* --------------------------------------------------------------------------
   Layout metrics & scroll direction
   -------------------------------------------------------------------------- */
let sections = [];
let metricById = new Map();
let maxScroll = 1;
let layoutDirty = true;

function measure() {
  sections = $$("[data-bg]").map((element) => ({
    el: element,
    top: element.getBoundingClientRect().top + window.scrollY,
    height: element.offsetHeight,
    bg: element.dataset.bg,
    ink: element.dataset.ink,
    accent: element.dataset.accent,
    brand: element.dataset.brand,
    dread: Number(element.dataset.dread),
  }));
  metricById = new Map(sections.filter((section) => section.el.id).map((section) => [section.el.id, section]));
  maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  layoutDirty = false;
}

function updateDistance(scrollRatio) {
  let label;
  const loopMetric = getMetric("loop");
  const arrivalMetric = getMetric("arrival");
  if (state.inside) label = "已到家";
  else if (arrivalMetric && window.scrollY >= arrivalMetric.top - 4) label = "已到达";
  else if (loopMetric && window.scrollY >= loopMetric.top - 4) label = "距家 80 m";
  else if (scrollRatio >= 0.975) label = "已到达";
  else {
    const meters = Math.max(0, Math.round((3800 * (1 - scrollRatio)) / 10) * 10);
    label = meters >= 1000 ? `距家 ${(meters / 1000).toFixed(1)} km` : `距家 ${meters} m`;
  }
  setText(distanceText, label);
}

function updateTitle() {
  if (state.awayTitle) return setTitle("归途 NIGHTLINE · 我们等你回来");
  if (state.inside) return setTitle("归途 NIGHTLINE · 别回头");
  if (state.dread < 0.38) return setTitle("归途 NIGHTLINE · 夜再深，也把你送回家");
  if (state.dread < 0.63) return setTitle("归途 NIGHTLINE · 路线已更新");
  if (state.dread < 0.79) return setTitle("归途 NIGHTLINE · 后排提醒");
  if (state.dread < 0.89) return setTitle("归途 NIGHTLINE · 请勿回头看");
  return setTitle("归途 NIGHTLINE · 你已到达");
}
function setTitle(value) {
  if (document.title !== value) document.title = value;
}

let audioDreadSnapshot = -1;
let audioInsideSnapshot = null;
let ticking = false;

function updateAtmosphere(dread) {
  const grainOpacity = Math.max(state.inside ? 0.11 : 0, clamp((dread - 0.43) * 0.6, 0, 0.27));
  const vignetteOpacity = Math.max(state.inside ? 0.22 : 0, clamp((dread - 0.27) * 1.35, 0, 1));
  const scanOpacity = clamp((dread - 0.58) * 1.15, 0, 0.42);
  grain.style.opacity = grainOpacity.toFixed(3);
  vignette.style.opacity = vignetteOpacity.toFixed(3);
  scanlines.style.opacity = scanOpacity.toFixed(3);
}

function updateFrame() {
  if (layoutDirty || !sections.length) measure();
  ticking = false;
  const viewportHeight = window.innerHeight;
  const middle = window.scrollY + viewportHeight * 0.5;

  let index = sections.findIndex((section) => section.top + section.height > middle);
  if (index < 0) index = sections.length - 1;
  const current = sections[index];
  const next = sections[Math.min(index + 1, sections.length - 1)];
  const localProgress = clamp(((middle - current.top) / current.height - 0.58) / 0.42);
  const blend = index === sections.length - 1 ? 0 : localProgress;

  root.style.setProperty("--bg", mixColor(current.bg, next.bg, blend));
  root.style.setProperty("--ink", mixColor(current.ink, next.ink, blend));
  root.style.setProperty("--accent", mixColor(current.accent, next.accent, blend));
  root.style.setProperty("--brand", mixColor(current.brand, next.brand, blend));
  const dread = current.dread + (next.dread - current.dread) * blend;
  state.dread = dread;
  root.style.setProperty("--dread", dread.toFixed(3));

  const scrollRatio = clamp(window.scrollY / maxScroll);
  journeyFill.style.transform = `scaleX(${scrollRatio.toFixed(4)})`;
  journeyCar.style.left = `${(1.5 + scrollRatio * 97).toFixed(2)}%`;
  updateDistance(scrollRatio);
  updateAtmosphere(dread);

  updateReplay();
  updateLoop();
  updateArrival();
  updateTitle();

  if (Math.abs(dread - audioDreadSnapshot) > 0.006 || state.inside !== audioInsideSnapshot) {
    audioDreadSnapshot = dread;
    audioInsideSnapshot = state.inside;
    nightAudio.update(dread, state.inside);
  }
}

function requestFrame() {
  if (ticking) return;
  ticking = true;
  window.requestAnimationFrame(updateFrame);
}

window.addEventListener("scroll", requestFrame, { passive: true });
window.addEventListener("resize", () => {
  layoutDirty = true;
  updateScreenNote();
  if (state.scareActive) syncScareArtwork();
  requestFrame();
});
if (window.ResizeObserver) {
  const resizeObserver = new ResizeObserver(() => {
    layoutDirty = true;
    requestFrame();
  });
  resizeObserver.observe(document.querySelector("main"));
}
motionQuery.addEventListener("change", (event) => {
  state.reduced = event.matches;
});

/* --------------------------------------------------------------------------
   Grain, timers, count-up, notes, whispers, twitches
   -------------------------------------------------------------------------- */
const grainContext = grain.getContext("2d");
const grainImage = grainContext.createImageData(grain.width, grain.height);
let lastGrainPaint = 0;

function paintGrain(timestamp) {
  const opacity = Number.parseFloat(grain.style.opacity || "0");
  if (!state.reduced && opacity > 0.015 && timestamp - lastGrainPaint > 78) {
    lastGrainPaint = timestamp;
    const data = grainImage.data;
    for (let index = 0; index < data.length; index += 4) {
      const value = Math.random() * 255;
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
      data[index + 3] = 255;
    }
    grainContext.putImageData(grainImage, 0, 0);
  }
  window.requestAnimationFrame(paintGrain);
}
window.requestAnimationFrame(paintGrain);

function updateScreenNote() {
  screenNote.textContent = `你面前的屏幕是 ${window.innerWidth} × ${window.innerHeight}。屏幕后面没有窗。`;
}

function updateTimers() {
  const elapsed = (Date.now() - state.startedAt) / 1000;
  setText(withUs, formatDuration(elapsed));
  setText(camClock, formatDuration(13 * 60 + 33 + elapsed));
  setText(camHudClock, formatTimeOfDay(23 * 3600 + 38 * 60 + 14 + elapsed));
}
window.setInterval(updateTimers, 1000);

let countStarted = false;
function startCount() {
  if (countStarted) return;
  countStarted = true;
  const target = Number(livesCount.dataset.count);
  if (state.reduced) {
    livesCount.textContent = target.toLocaleString("en-US");
    return;
  }
  const started = performance.now();
  function step(timestamp) {
    const progress = clamp((timestamp - started) / 1700);
    const eased = 1 - Math.pow(1 - progress, 3);
    livesCount.textContent = Math.floor(target * eased).toLocaleString("en-US");
    if (progress < 1) window.requestAnimationFrame(step);
  }
  window.requestAnimationFrame(step);
}
if ("IntersectionObserver" in window) {
  const countObserver = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      countObserver.disconnect();
      startCount();
    }
  }, { threshold: 0.45 });
  countObserver.observe(livesCount);
} else {
  startCount();
}

const WHISPERS = [
  "别回头。",
  "你听见后排的呼吸了吗。",
  "还有 80 米。",
  "它一直在看你。",
  "别数路灯。",
  "司机没有回头。",
  "你的椅子，刚才动了一下。",
];
let whisperIndex = 0;
let whisperTimer = 0;
let whisperHideTimer = 0;

function scheduleWhisper() {
  clearTimeout(whisperTimer);
  whisperTimer = window.setTimeout(() => {
    if (state.dread > 0.52 && !state.inside && !state.scareActive && !document.hidden) {
      whisper.textContent = WHISPERS[whisperIndex % WHISPERS.length];
      whisperIndex += 1;
      whisper.classList.add("is-on");
      nightAudio.whisper();
      clearTimeout(whisperHideTimer);
      whisperHideTimer = window.setTimeout(() => whisper.classList.remove("is-on"), 3600);
    }
  }, 7000);
}

function handleActivity() {
  if (whisper.classList.contains("is-on")) {
    whisper.classList.remove("is-on");
    clearTimeout(whisperHideTimer);
  }
  scheduleWhisper();
}
window.addEventListener("pointermove", handleActivity, { passive: true });
window.addEventListener("scroll", handleActivity, { passive: true });
window.addEventListener("keydown", handleActivity);

window.setInterval(() => {
  if (state.reduced || state.dread < 0.2 || document.hidden) return;
  if (Math.random() > Math.min(0.78, 0.16 + state.dread * 0.62)) return;
  const pool = $$(".twitch").filter((element) => {
    const rect = element.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight && rect.width > 0;
  });
  if (!pool.length) return;
  const element = pool[Math.floor(Math.random() * pool.length)];
  if (!element.animate) return;
  const amount = 1.2 + state.dread * state.dread * 8;
  const dx = (Math.random() - 0.5) * amount;
  const dy = (Math.random() - 0.5) * amount * 0.7;
  const rotation = (Math.random() - 0.5) * amount * 0.45;
  element.animate(
    [
      { translate: `${dx.toFixed(2)}px ${dy.toFixed(2)}px`, rotate: `${rotation.toFixed(2)}deg` },
      { translate: "0 0", rotate: "0deg" },
    ],
    { duration: 95, easing: "steps(2, end)" },
  );
}, 270);

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    state.awaySince = Date.now();
    if (nightAudio.on && nightAudio.ctx && nightAudio.ctx.state === "running") {
      nightAudio.ctx.suspend().catch(() => {});
    }
    if (state.dread > 0.4 || state.inside) {
      state.awayTitle = true;
      updateTitle();
    }
  } else {
    state.awayTitle = false;
    if (state.awaySince) {
      const away = Math.round((Date.now() - state.awaySince) / 1000);
      if (away > 1 && (state.dread > 0.4 || state.inside)) {
        showToast(`你离开了 ${away} 秒。路线一直在这儿。`);
      }
    }
    state.awaySince = 0;
    if (nightAudio.on && nightAudio.ctx && nightAudio.ctx.state === "suspended") {
      nightAudio.ctx.resume().catch(() => {});
    }
    handleActivity();
    updateFrame();
  }
});

/* --------------------------------------------------------------------------
   Boot
   -------------------------------------------------------------------------- */
function init() {
  try {
    const previous = Number.parseInt(window.localStorage.getItem("guitu-nightline-visits") || "0", 10);
    state.visits = Math.max(1, (Number.isFinite(previous) ? previous : 0) + 1);
    window.localStorage.setItem("guitu-nightline-visits", String(state.visits));
  } catch {
    state.visits = 1;
  }
  visitCount.textContent = `第 ${state.visits} 次查看`;

  setRoute(0, false);
  setSeat("right", false);
  paintCameraStatic();
  setCamera("front", false);
  updateScreenNote();
  syncAudioUI();
  updateTimers();

  measure();
  updateFrame();
  scheduleWhisper();

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      layoutDirty = true;
      requestFrame();
    });
  }
  window.addEventListener("load", () => {
    layoutDirty = true;
    requestFrame();
  });
}

init();
