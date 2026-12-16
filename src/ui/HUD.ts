import { AudioEngine } from '../audio/AudioEngine';
import { AudioTelemetry, GeneratorWaveform } from '../audio/AudioTypes';
import { CameraPreset } from '../experiences/03_Soundscapes/SoundscapesExperience';

export type ExperienceId =
  | 'calibration'
  | 'living-sound'
  | 'cymatica'
  | 'universe'
  | 'soundscapes'
  | 'sound-dna';

export class HUD {
  private readonly root: HTMLElement;
  private readonly audio: AudioEngine;
  private hudHidden = false;
  public onExperienceSelect?: (id: ExperienceId) => void;
  public onCameraPresetSelect?: (preset: CameraPreset) => void;
  public onDNARecordToggle?: () => void;
  public onDNAAnalyzeFile?: (file?: File) => void;
  public onDNAResetView?: () => void;
  public onDNAExportPNG?: () => void;
  public onDNAExportSVG?: () => void;
  public onRecordClipToggle?: () => void;
  public onPresetChange?: () => void;

  private expButtons: Map<ExperienceId, HTMLButtonElement> = new Map();
  private camStrip!: HTMLElement;
  private camButtons: Map<CameraPreset, HTMLButtonElement> = new Map();
  private isSoundscapesActive = false;

  private dnaStrip!: HTMLElement;
  private btnDnaRecord!: HTMLButtonElement;
  private btnDnaAnalyze!: HTMLButtonElement;
  private dnaFileInput!: HTMLInputElement;
  private btnDnaReset!: HTMLButtonElement;
  private btnDnaPng!: HTMLButtonElement;
  private btnDnaSvg!: HTMLButtonElement;
  private dnaRecordStatus!: HTMLElement;

  // Source controls
  private btnMic!: HTMLButtonElement;
  private btnFile!: HTMLButtonElement;
  private btnGen!: HTMLButtonElement;
  private bottomLeftPlaque!: HTMLElement;
  private btnMobileControls!: HTMLButtonElement;

  private drawerFile!: HTMLElement;
  private drawerGen!: HTMLElement;
  private statusEl!: HTMLElement;

  // File UI
  private fileInput!: HTMLInputElement;
  private btnFileSelect!: HTMLButtonElement;
  private btnFilePlay!: HTMLButtonElement;
  private fileNameEl!: HTMLElement;
  private fileScrubber!: HTMLInputElement;
  private fileTimeEl!: HTMLElement;

  // Generator UI
  private waveButtons: Map<GeneratorWaveform, HTMLButtonElement> = new Map();
  private freqSlider!: HTMLInputElement;
  private freqReadout!: HTMLElement;
  private gainSlider!: HTMLInputElement;
  private gainReadout!: HTMLElement;
  private btnSweep!: HTMLButtonElement;

  // Telemetry readouts
  private valState!: HTMLElement;
  private valPeakHz!: HTMLElement;
  private valDb!: HTMLElement;
  private valCentroid!: HTMLElement;
  private valFlatness!: HTMLElement;
  private valFps!: HTMLElement;
  private modalRow!: HTMLElement;
  private keyExtraA!: HTMLElement;
  private valExtraA!: HTMLElement;
  private keyExtraB!: HTMLElement;
  private valExtraB!: HTMLElement;
  private cellExtraC!: HTMLElement;
  private keyExtraC!: HTMLElement;
  private valExtraC!: HTMLElement;

  private meterBass!: HTMLElement;
  private numBass!: HTMLElement;
  private meterMid!: HTMLElement;
  private numMid!: HTMLElement;
  private meterHigh!: HTMLElement;
  private numHigh!: HTMLElement;

  private btnHudToggle!: HTMLButtonElement;
  private btnRecClip!: HTMLButtonElement;
  private epistemicEl!: HTMLElement;

  private onboardingOverlay!: HTMLElement;
  private btnOnboardMic!: HTMLButtonElement;
  private btnOnboardDemo!: HTMLButtonElement;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(root: HTMLElement, audio: AudioEngine) {
    this.root = root;
    this.audio = audio;

    this.renderMarkup();
    this.bindEvents();

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  private renderMarkup(): void {
    this.root.innerHTML = `
      <!-- Top-Left: Wordmark & Experience Selector -->
      <section class="hud-plaque hud-top-left" aria-label="Laboratory Header">
        <div class="brand-header">
          <span class="brand-wordmark">ECHO</span>
          <span class="brand-subtitle">DIGITAL SOUND LABORATORY</span>
        </div>
        <div class="experience-strip">
          <button type="button" data-exp="calibration" class="exp-btn">[00 CALIBRATION]</button>
          <button type="button" data-exp="living-sound" class="exp-btn active">[01 LIVING SOUND]</button>
          <button type="button" data-exp="cymatica" class="exp-btn">[02 CYMATICA]</button>
          <button type="button" data-exp="universe" class="exp-btn">[03 UNIVERSE]</button>
          <button type="button" data-exp="soundscapes" class="exp-btn">[04 SOUNDSCAPES]</button>
          <button type="button" data-exp="sound-dna" class="exp-btn">[05 SOUND DNA]</button>
        </div>
        <div id="camera-preset-strip" class="experience-strip" style="display: none; border-top: 1px solid var(--hairline); margin-top: 10px;">
          <button type="button" data-cam="ORBITAL" class="exp-btn active">[1 ORBITAL]</button>
          <button type="button" data-cam="FLYTHROUGH" class="exp-btn">[2 FLYTHROUGH]</button>
          <button type="button" data-cam="TOPOGRAPHIC" class="exp-btn">[3 TOPOGRAPHIC]</button>
        </div>
        <div id="dna-control-strip" class="experience-strip" style="display: none; border-top: 1px solid var(--hairline); margin-top: 10px; flex-direction: column; gap: 6px;">
          <div style="display: flex; flex-wrap: wrap; gap: 6px;">
            <input type="file" id="dna-file-picker" class="file-input-hidden" accept=".wav,.mp3,.m4a,.flac,.ogg,audio/*" />
            <button type="button" id="btn-dna-record" class="exp-btn">[RECORD SPECIMEN]</button>
            <button type="button" id="btn-dna-analyze" class="exp-btn">[ANALYZE FILE]</button>
            <button type="button" id="btn-dna-reset" class="exp-btn">[RESET VIEW]</button>
            <button type="button" id="btn-dna-png" class="exp-btn">[EXPORT 4K PNG]</button>
            <button type="button" id="btn-dna-svg" class="exp-btn">[EXPORT SVG]</button>
          </div>
          <div id="dna-record-status" class="source-status">READY // BUILT-IN REFERENCE SPECIMEN</div>
        </div>
      </section>

      <!-- Top-Right: HUD Toggle, Clip Recorder & Epistemic Badge -->
      <div class="hud-plaque hud-top-right hud-toggle-wrap">
        <div class="hud-top-actions">
          <button type="button" id="btn-rec-clip" class="hud-toggle-btn">[REC CLIP]</button>
          <button type="button" id="btn-hud-toggle" class="hud-toggle-btn">[H] HIDE HUD</button>
        </div>
        <div id="epistemic-badge" class="epistemic-badge">MODE 00 // ACOUSTIC CALIBRATION — DIRECT SIGNAL TELEMETRY</div>
      </div>

      <!-- First-Visit Start Overlay -->
      <div id="echo-onboarding" class="onboarding-overlay" role="dialog" aria-label="Initialize Acoustic Engine">
        <div class="onboarding-plaque">
          <div class="onboarding-title">ECHO // DIGITAL SOUND LABORATORY</div>
          <div class="onboarding-copy">
            100% client-side Web Audio &amp; WebGL acoustic laboratory. Select an input source to initialize the audio context.
          </div>
          <div class="onboarding-actions">
            <button type="button" id="onboard-mic" class="ctrl-btn">[USE MICROPHONE]</button>
            <button type="button" id="onboard-demo" class="ctrl-btn active">[PLAY BUILT-IN DEMO]</button>
          </div>
          <div class="onboarding-hints">
            KEYS: [1–5] MODES &nbsp;•&nbsp; [SPACE] PAUSE/RESUME &nbsp;•&nbsp; [H] HIDE HUD
          </div>
        </div>
      </div>

      <!-- Bottom-Left: Input Source Switcher -->
      <section id="hud-bottom-left" class="hud-plaque hud-bottom-left" aria-label="Acoustic Input">
        <div class="source-header-row">
          <div class="section-label">INPUT SOURCE</div>
          <button type="button" id="btn-mobile-controls" class="mobile-controls-btn">[CONTROLS]</button>
        </div>
        <div class="source-tabs">
          <button type="button" id="src-mic" class="ctrl-btn">[MIC]</button>
          <button type="button" id="src-file" class="ctrl-btn">[AUDIO FILE]</button>
          <button type="button" id="src-gen" class="ctrl-btn">[SIGNAL GEN]</button>
        </div>

        <div id="source-status" class="source-status" style="margin-top: 8px;">IDLE — SELECT SOURCE TO INITIALIZE</div>

        <!-- Audio File Drawer -->
        <div id="drawer-file" class="source-drawer">
          <div class="file-row">
            <input type="file" id="file-picker" class="file-input-hidden" accept=".mp3,.wav,.ogg,.flac,.m4a,audio/*" />
            <button type="button" id="btn-file-select" class="ctrl-btn">LOAD FILE</button>
            <button type="button" id="btn-file-play" class="ctrl-btn">PLAY</button>
            <span id="file-name" class="file-name">NO FILE LOADED</span>
          </div>
          <div class="scrubber-row">
            <input type="range" id="file-scrubber" class="swiss-range" min="0" max="100" step="0.1" value="0" />
            <span id="file-time" class="time-readout">00:00 / 00:00</span>
          </div>
        </div>

        <!-- Signal Generator Drawer -->
        <div id="drawer-gen" class="source-drawer">
          <div class="wave-row">
            <button type="button" data-wave="sine" class="ctrl-btn active">SINE</button>
            <button type="button" data-wave="triangle" class="ctrl-btn">TRI</button>
            <button type="button" data-wave="sawtooth" class="ctrl-btn">SAW</button>
            <button type="button" data-wave="square" class="ctrl-btn">SQR</button>
          </div>
          <div class="slider-group">
            <div class="slider-header">
              <span>FREQUENCY</span>
              <span id="gen-freq-val" class="slider-val">440.0 Hz</span>
            </div>
            <input type="range" id="gen-freq" class="swiss-range" min="20" max="2000" step="1" value="440" />
          </div>
          <div class="slider-group">
            <div class="slider-header">
              <span>OUTPUT GAIN</span>
              <span id="gen-gain-val" class="slider-val">0.18</span>
            </div>
            <input type="range" id="gen-gain" class="swiss-range" min="0" max="0.5" step="0.01" value="0.18" />
          </div>
          <div class="gen-actions">
            <button type="button" id="btn-sweep" class="ctrl-btn" style="flex: 1;">[SWEEP 60→1200 Hz]</button>
          </div>
        </div>
      </section>

      <!-- Bottom-Right: Live Scientific Telemetry -->
      <section class="hud-plaque hud-bottom-right" aria-label="Acoustic Telemetry">
        <div class="section-label">LIVE TELEMETRY</div>
        <div class="telemetry-grid">
          <div class="tele-cell">
            <span class="tele-key">STATE</span>
            <span id="tele-state" class="tele-val">SILENCE</span>
          </div>
          <div class="tele-cell">
            <span class="tele-key">PEAK HZ</span>
            <span id="tele-peak" class="tele-val">0.0 Hz</span>
          </div>
          <div class="tele-cell">
            <span class="tele-key">LEVEL (dBFS)</span>
            <span id="tele-db" class="tele-val">-100.0 dB</span>
          </div>
          <div class="tele-cell">
            <span class="tele-key">CENTROID</span>
            <span id="tele-centroid" class="tele-val">0 Hz</span>
          </div>
          <div class="tele-cell">
            <span class="tele-key">FLATNESS</span>
            <span id="tele-flatness" class="tele-val">0.000</span>
          </div>
          <div class="tele-cell">
            <span class="tele-key">FPS</span>
            <span id="tele-fps" class="tele-val">0</span>
          </div>
          <div id="tele-modal-row" class="tele-cell" style="display: none; grid-column: 1 / -1; border-top: 1px solid var(--hairline); padding-top: 8px; flex-direction: row; justify-content: space-between; gap: 10px;">
            <div class="tele-cell">
              <span id="tele-extra-key-a" class="tele-key">EIGENMODE</span>
              <span id="tele-extra-val-a" class="tele-val">(2, 3)</span>
            </div>
            <div class="tele-cell">
              <span id="tele-extra-key-b" class="tele-key">RESONANCE LOCK</span>
              <span id="tele-extra-val-b" class="tele-val">0%</span>
            </div>
            <div id="tele-extra-c" class="tele-cell" style="display: none; text-align: right;">
              <span id="tele-extra-key-c" class="tele-key">HARMONIC RATIO</span>
              <span id="tele-extra-val-c" class="tele-val">0%</span>
            </div>
          </div>
        </div>

        <div class="meters-stack">
          <div class="meter-row">
            <span class="meter-label">BASS</span>
            <div class="meter-track"><div id="meter-bass" class="meter-fill"></div></div>
            <span id="num-bass" class="meter-num">0.00</span>
          </div>
          <div class="meter-row">
            <span class="meter-label">MID</span>
            <div class="meter-track"><div id="meter-mid" class="meter-fill"></div></div>
            <span id="num-mid" class="meter-num">0.00</span>
          </div>
          <div class="meter-row">
            <span class="meter-label">HIGH</span>
            <div class="meter-track"><div id="meter-high" class="meter-fill"></div></div>
            <span id="num-high" class="meter-num">0.00</span>
          </div>
        </div>
      </section>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-exp]').forEach((btn) => {
      const id = btn.dataset.exp as ExperienceId;
      this.expButtons.set(id, btn);
    });

    this.camStrip = this.q('#camera-preset-strip');
    this.root.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
      const preset = btn.dataset.cam as CameraPreset;
      this.camButtons.set(preset, btn);
    });

    this.dnaStrip = this.q('#dna-control-strip');
    this.btnDnaRecord = this.q('#btn-dna-record');
    this.btnDnaAnalyze = this.q('#btn-dna-analyze');
    this.dnaFileInput = this.q('#dna-file-picker');
    this.btnDnaReset = this.q('#btn-dna-reset');
    this.btnDnaPng = this.q('#btn-dna-png');
    this.btnDnaSvg = this.q('#btn-dna-svg');
    this.dnaRecordStatus = this.q('#dna-record-status');

    this.bottomLeftPlaque = this.q('#hud-bottom-left');
    this.btnMobileControls = this.q('#btn-mobile-controls');
    this.btnMic = this.q('#src-mic');
    this.btnFile = this.q('#src-file');
    this.btnGen = this.q('#src-gen');
    this.drawerFile = this.q('#drawer-file');
    this.drawerGen = this.q('#drawer-gen');
    this.statusEl = this.q('#source-status');

    this.fileInput = this.q('#file-picker');
    this.btnFileSelect = this.q('#btn-file-select');
    this.btnFilePlay = this.q('#btn-file-play');
    this.fileNameEl = this.q('#file-name');
    this.fileScrubber = this.q('#file-scrubber');
    this.fileTimeEl = this.q('#file-time');

    this.root.querySelectorAll<HTMLButtonElement>('[data-wave]').forEach((btn) => {
      const wave = btn.dataset.wave as GeneratorWaveform;
      this.waveButtons.set(wave, btn);
    });
    this.freqSlider = this.q('#gen-freq');
    this.freqReadout = this.q('#gen-freq-val');
    this.gainSlider = this.q('#gen-gain');
    this.gainReadout = this.q('#gen-gain-val');
    this.btnSweep = this.q('#btn-sweep');

    this.valState = this.q('#tele-state');
    this.valPeakHz = this.q('#tele-peak');
    this.valDb = this.q('#tele-db');
    this.valCentroid = this.q('#tele-centroid');
    this.valFlatness = this.q('#tele-flatness');
    this.valFps = this.q('#tele-fps');
    this.modalRow = this.q('#tele-modal-row');
    this.keyExtraA = this.q('#tele-extra-key-a');
    this.valExtraA = this.q('#tele-extra-val-a');
    this.keyExtraB = this.q('#tele-extra-key-b');
    this.valExtraB = this.q('#tele-extra-val-b');
    this.cellExtraC = this.q('#tele-extra-c');
    this.keyExtraC = this.q('#tele-extra-key-c');
    this.valExtraC = this.q('#tele-extra-val-c');

    this.meterBass = this.q('#meter-bass');
    this.numBass = this.q('#num-bass');
    this.meterMid = this.q('#meter-mid');
    this.numMid = this.q('#num-mid');
    this.meterHigh = this.q('#meter-high');
    this.numHigh = this.q('#num-high');

    this.btnHudToggle = this.q('#btn-hud-toggle');
    this.btnRecClip = this.q('#btn-rec-clip');
    this.epistemicEl = this.q('#epistemic-badge');

    this.onboardingOverlay = this.q('#echo-onboarding');
    this.btnOnboardMic = this.q('#onboard-mic');
    this.btnOnboardDemo = this.q('#onboard-demo');
  }

  private q<T extends HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) {
      throw new Error(`HUD element missing: ${selector}`);
    }
    return el;
  }

  private bindEvents(): void {
    this.expButtons.forEach((btn, id) => {
      btn.addEventListener('click', () => {
        this.setActiveExperience(id);
        this.onExperienceSelect?.(id);
      });
    });

    this.camButtons.forEach((btn, preset) => {
      btn.addEventListener('click', () => {
        this.setCameraPreset(preset);
        this.onCameraPresetSelect?.(preset);
      });
    });

    this.btnDnaRecord.addEventListener('click', () => {
      this.onDNARecordToggle?.();
    });
    this.btnDnaAnalyze.addEventListener('click', () => {
      if (this.audio.getLoadedFile()) {
        this.onDNAAnalyzeFile?.();
      } else {
        this.dnaFileInput.click();
      }
    });
    this.dnaFileInput.addEventListener('change', () => {
      const file = this.dnaFileInput.files?.[0];
      if (file) {
        this.onDNAAnalyzeFile?.(file);
        this.dnaFileInput.value = '';
      }
    });
    this.btnDnaReset.addEventListener('click', () => {
      this.onDNAResetView?.();
    });
    this.btnDnaPng.addEventListener('click', () => {
      this.onDNAExportPNG?.();
    });
    this.btnDnaSvg.addEventListener('click', () => {
      this.onDNAExportSVG?.();
    });

    this.btnMobileControls.addEventListener('click', () => {
      const open = this.bottomLeftPlaque.classList.toggle('mobile-controls-open');
      this.btnMobileControls.classList.toggle('active', open);
    });

    this.btnMic.addEventListener('click', () => {
      void this.activateMicrophone();
    });

    this.btnFile.addEventListener('click', () => {
      void this.activateFileMode();
    });

    this.btnGen.addEventListener('click', () => {
      void this.activateGenerator();
    });

    this.btnFileSelect.addEventListener('click', () => {
      this.fileInput.click();
    });

    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (file) {
        void this.loadAudioFile(file);
      }
    });

    this.btnFilePlay.addEventListener('click', () => {
      void this.audio.toggleFilePlayPause();
    });

    this.fileScrubber.addEventListener('input', () => {
      const pct = Number(this.fileScrubber.value);
      const state = this.audio.getFileState();
      if (state.duration > 0) {
        this.audio.seekFile((pct / 100) * state.duration);
      }
    });

    this.waveButtons.forEach((btn, wave) => {
      btn.addEventListener('click', () => {
        this.audio.setGeneratorWaveform(wave);
        this.waveButtons.forEach((b, w) => b.classList.toggle('active', w === wave));
        this.onPresetChange?.();
      });
    });

    this.freqSlider.addEventListener('input', () => {
      if (this.audio.getGeneratorConfig().sweepActive) {
        this.audio.toggleGeneratorSweep(false);
        this.btnSweep.classList.remove('active');
      }
      const hz = Number(this.freqSlider.value);
      this.audio.setGeneratorFrequency(hz);
      this.freqReadout.textContent = `${hz.toFixed(1)} Hz`;
      this.onPresetChange?.();
    });

    this.gainSlider.addEventListener('input', () => {
      const gain = Number(this.gainSlider.value);
      this.audio.setGeneratorGain(gain);
      this.gainReadout.textContent = gain.toFixed(2);
      this.onPresetChange?.();
    });

    this.btnSweep.addEventListener('click', () => {
      this.audio.toggleGeneratorSweep();
      const active = this.audio.getGeneratorConfig().sweepActive;
      this.btnSweep.classList.toggle('active', active);
      this.onPresetChange?.();
    });

    this.btnHudToggle.addEventListener('click', () => {
      this.toggleHud();
    });

    this.btnRecClip.addEventListener('click', () => {
      this.onRecordClipToggle?.();
    });

    this.btnOnboardMic.addEventListener('click', () => {
      this.dismissOnboarding();
      void this.activateMicrophone();
    });

    this.btnOnboardDemo.addEventListener('click', () => {
      this.dismissOnboarding();
      if (!this.audio.getGeneratorConfig().sweepActive) {
        this.audio.toggleGeneratorSweep(true);
        this.btnSweep.classList.add('active');
      }
      void this.activateGenerator();
    });
  }

  private async activateMicrophone(): Promise<void> {
    this.setSourceTabs('microphone');
    this.statusEl.classList.remove('error');
    this.statusEl.textContent = 'REQUESTING MICROPHONE ACCESS...';
    try {
      await this.audio.setSourceMicrophone();
      this.statusEl.textContent = 'MICROPHONE ACTIVE // RAW UNCOLORED INPUT';
    } catch (err) {
      this.statusEl.classList.add('error');
      this.statusEl.textContent =
        err instanceof Error ? `MIC ERROR: ${err.message}` : 'MIC ACCESS DENIED';
      this.setSourceTabs('idle');
    }
  }

  private async activateFileMode(): Promise<void> {
    this.setSourceTabs('file');
    this.statusEl.classList.remove('error');
    await this.audio.setSourceFile();
    const state = this.audio.getFileState();
    this.statusEl.textContent = state.fileName
      ? `FILE SOURCE ACTIVE // ${state.fileName}`
      : 'SELECT AN AUDIO FILE (.MP3, .WAV, .OGG, .FLAC, .M4A)';
  }

  private async loadAudioFile(file: File): Promise<void> {
    this.setSourceTabs('file');
    this.statusEl.classList.remove('error');
    try {
      await this.audio.setSourceFile(file);
      this.fileNameEl.textContent = file.name;
      this.statusEl.textContent = `PLAYING // ${file.name}`;
    } catch (err) {
      this.statusEl.classList.add('error');
      this.statusEl.textContent =
        err instanceof Error ? `FILE ERROR: ${err.message}` : 'UNABLE TO DECODE FILE';
    }
  }

  private async activateGenerator(): Promise<void> {
    this.setSourceTabs('generator');
    this.statusEl.classList.remove('error');
    await this.audio.setSourceGenerator();
    this.statusEl.textContent = 'CALIBRATED SIGNAL GENERATOR ACTIVE';
  }

  private setSourceTabs(source: 'idle' | 'microphone' | 'file' | 'generator'): void {
    this.btnMic.classList.toggle('active', source === 'microphone');
    this.btnFile.classList.toggle('active', source === 'file');
    this.btnGen.classList.toggle('active', source === 'generator');

    this.drawerFile.classList.toggle('open', source === 'file');
    this.drawerGen.classList.toggle('open', source === 'generator');
  }

  public setActiveExperience(id: ExperienceId): void {
    this.expButtons.forEach((btn, key) => {
      btn.classList.toggle('active', key === id);
    });
    this.isSoundscapesActive = id === 'soundscapes';
    this.camStrip.style.display = this.isSoundscapesActive ? 'flex' : 'none';
    if (this.isSoundscapesActive) {
      this.setCameraPreset('ORBITAL');
    }
    this.dnaStrip.style.display = id === 'sound-dna' ? 'flex' : 'none';
  }

  public setDNARecordState(isRecording: boolean, statusText: string): void {
    this.btnDnaRecord.classList.toggle('active', isRecording);
    this.btnDnaRecord.textContent = isRecording ? '[STOP RECORDING]' : '[RECORD SPECIMEN]';
    this.dnaRecordStatus.textContent = statusText;
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.camButtons.forEach((btn, key) => {
      btn.classList.toggle('active', key === preset);
    });
  }

  public setEpistemicLabel(label: string): void {
    this.epistemicEl.textContent = label;
  }

  public setExtraTelemetry(
    keyA: string,
    valA: string,
    keyB: string,
    valB: string,
    keyC?: string,
    valC?: string
  ): void {
    this.modalRow.style.display = 'flex';
    this.keyExtraA.textContent = keyA;
    this.valExtraA.textContent = valA;
    this.keyExtraB.textContent = keyB;
    this.valExtraB.textContent = valB;
    if (keyC && valC !== undefined) {
      this.cellExtraC.style.display = 'flex';
      this.keyExtraC.textContent = keyC;
      this.valExtraC.textContent = valC;
    } else {
      this.cellExtraC.style.display = 'none';
    }
  }

  public clearExtraTelemetry(): void {
    this.modalRow.style.display = 'none';
  }

  public dismissOnboarding(): void {
    this.onboardingOverlay.classList.add('dismissed');
  }

  public setClipRecordState(isRecording: boolean, label: string): void {
    this.btnRecClip.classList.toggle('recording', isRecording);
    this.btnRecClip.textContent = label;
  }

  public syncGeneratorUI(): void {
    const cfg = this.audio.getGeneratorConfig();
    this.waveButtons.forEach((b, w) => b.classList.toggle('active', w === cfg.waveform));
    this.freqSlider.value = String(Math.round(cfg.frequency));
    this.freqReadout.textContent = `${cfg.frequency.toFixed(1)} Hz`;
    this.gainSlider.value = String(cfg.gain);
    this.gainReadout.textContent = cfg.gain.toFixed(2);
    this.btnSweep.classList.toggle('active', cfg.sweepActive);
  }

  public toggleHud(): void {
    this.hudHidden = !this.hudHidden;
    this.root.classList.toggle('hud-hidden', this.hudHidden);
    this.btnHudToggle.textContent = this.hudHidden ? '[H] SHOW HUD' : '[H] HIDE HUD';
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    if (e.key === 'h' || e.key === 'H') {
      this.toggleHud();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      void this.audio.togglePauseResume();
      return;
    }
    const keyMap: Record<string, ExperienceId> = {
      '0': 'calibration',
      '1': 'living-sound',
      '2': 'cymatica',
      '3': 'universe',
      '4': 'soundscapes',
      '5': 'sound-dna',
    };
    const targetMode = keyMap[e.key];
    if (targetMode) {
      this.setActiveExperience(targetMode);
      this.onExperienceSelect?.(targetMode);
    }
  }

  public update(telemetry: Readonly<AudioTelemetry>, fps: number): void {
    this.valState.textContent = telemetry.acousticState;
    this.valState.classList.toggle(
      'alert',
      telemetry.acousticState === 'TRANSIENT_PERCUSSIVE'
    );

    this.valPeakHz.textContent =
      telemetry.dominantFrequency > 0
        ? `${telemetry.dominantFrequency.toFixed(1)} Hz`
        : '0.0 Hz';

    this.valDb.textContent = `${telemetry.decibels.toFixed(1)} dB`;
    this.valCentroid.textContent = `${Math.round(telemetry.spectralCentroidHz)} Hz`;
    this.valFlatness.textContent = telemetry.spectralFlatness.toFixed(3);
    this.valFps.textContent = `${Math.round(fps)}`;

    const bassVal = Math.max(telemetry.subBass, telemetry.bass);
    const midVal = Math.max(telemetry.lowMid, telemetry.mid);
    const highVal = Math.max(telemetry.highMid, telemetry.treble);

    this.updateMeter(this.meterBass, this.numBass, bassVal);
    this.updateMeter(this.meterMid, this.numMid, midVal);
    this.updateMeter(this.meterHigh, this.numHigh, highVal);

    if (telemetry.source === 'generator') {
      const cfg = this.audio.getGeneratorConfig();
      if (cfg.sweepActive) {
        this.freqSlider.value = String(Math.round(cfg.frequency));
        this.freqReadout.textContent = `${cfg.frequency.toFixed(1)} Hz`;
      }
    } else if (telemetry.source === 'file') {
      const fState = this.audio.getFileState();
      this.btnFilePlay.textContent = fState.isPlaying ? 'PAUSE' : 'PLAY';
      if (fState.duration > 0) {
        this.fileScrubber.value = String((fState.currentTime / fState.duration) * 100);
        this.fileTimeEl.textContent = `${this.formatTime(fState.currentTime)} / ${this.formatTime(fState.duration)}`;
      }
    }
  }

  private updateMeter(fillEl: HTMLElement, numEl: HTMLElement, value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    fillEl.style.width = `${(clamped * 100).toFixed(1)}%`;
    fillEl.classList.toggle('peak', clamped > 0.78);
    numEl.textContent = clamped.toFixed(2);
  }

  private formatTime(sec: number): string {
    const total = Math.max(0, Math.floor(sec));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
  }
}
