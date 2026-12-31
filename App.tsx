import { BASS_NOTES_NAMES, BASS_RHYTHM_NAMES, BASS_SKIP_NAMES, COLOR_STEP_NAMES } from './src/bassrhythm';
import { KEYS_FOLLOW_NAMES, KEYS_RHYTHMS, KEYS_SKIP_NAMES, KeysState, keysPatternText } from './src/keys';
import { PAD_PRESETS, applyPadPreset, padVoiceJson, setPadVoice } from './src/padvoice';
import { PREROLLS, networkJson } from './src/network';
import { KEYS_PRESETS, KEYS_TYPE_NAMES, applyKeysPreset, keysVoiceJson, setKeysVoice } from './src/keysvoice';
import { FM_PRESETS, applyFMPreset, fmLayerJson, setFMPart } from './src/fmlayer';
import { WEAVE_PITCH_NAMES, WEAVE_SOUND_NAMES, WeaveLine, WeaveState, describeLine, lineSteps } from './src/weave';
import { FM_CHARACTER_NAMES, FM_VOICE_PRESETS, applyFMVoicePreset, fmVoiceJson, setFMVoice } from './src/fmvoice';
import { STARTER_JOURNEYS, addStarterJourney } from './src/starters';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, AppState, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

import {
  BedState,
  DrumState,
  FadeState,
  HarmonyState,
  LoopsState,
  MAX_JOURNEYS,
  PadState,
  SCENE_COUNT,
  SoundSlot,
  WandererState,
  addFavorite,
  applyFavorite,
  defaultState,
  deleteJourney,
  drumNoteLabel,
  droneChords,
  droneNotes,
  padChords,
  duplicateJourney,
  keyRoot,
  newJourney,
  keysChords,
  resolveLaneIds,
  dropLoops,
  noteName,
  padIsSteadyFifths,
  parseFavorites,
  relativeKey,
  removeFavorite,
  renameJourney,
  renameScene,
  DrumPatternMemory,
  rememberDrumPatterns,
  restoreDrumPatterns,
  silenceDrumPatterns,
  sceneLabel,
  SCENE_COPY_PARTS,
  copyScenePart,
  sceneConfigsJson,
  slotProfileId,
  weaveLineChannel,
  switchJourney,
  switchScene,
  toEngineJson,
  packPlan,
} from './src/config';
import { Favorite, addFav, copyFavs, favKey, favLabel, favsFor, removeFav, sameFavorite } from './src/soundFavs';
import { SOUND_MODE_NAMES, SoundMode, describeSoundNumber, fromSoundNumber, setSoundMode, soundModeFor, soundNumberMax, toSoundNumber } from './src/soundnumber';
import { PROBE_TESTS, ProbeMessage, probeNext } from './src/soundprobe';
import { OUTPUT_MODE_NAMES } from './src/outputmode';
import { LANE_BREATHE_NAMES } from './src/lanebreath';
import { AMBIENCE_LANE, BAR_CHOICES, KIND_NAMES, LANE_COUNT, LibraryLoop, SEMI_RANGE, NUDGE_RANGE, matchGain, NEAR_NAMES, bestFit, filterLoops, instrumentList, instrumentOf, addToLibrary, barsFromLength, fingerprintOf, folderNames, isAudioFile, loopPath, parseLibrary, planDuplicates, setLoopDir, tempoFromName } from './src/looplib';
import { nudgeFromOnsets } from './src/timing';
import { SCENE_CHANGE_NAMES, nextSceneChangeAt, sceneChangeWhen } from './src/sceneChange';
import { FILTER_FOCUS_NAMES, FILTER_PRESETS, filterSummary, filterTargetsJson, focusIncludes, hzToCc, moduleChannels, nextFilterFocus, nextFilterPreset } from './src/filters';
import { collapseAll, expandAll, parseSectionUi, toggleSection } from './src/sectionui';
import { ENDING_FADE_NAMES, STOP_STYLE_NAMES, barsLeftText, endingJson, endingSentence, nextStopStyle } from './src/ending';
import { DELAY_NOTES, FxPart, FxPartState, panText, uglyFxJson } from './src/uglyfx';
import { BASS_PARAMS, BASS_PRESETS, BassParamDef, applyBassPreset, bassVoiceJson, paramText, setBassParam } from './src/bassvoice';
import { BODY_SNARE_TYPES, DRUM_TYPES, HAT_VOICES, METAL_HAT_TYPES, SAMPLE_PACK_TYPE, drumTuneText, drumVoicesJson } from './src/drumvoice';
import { MAX_PACK_GROUPS, cleanGroupName, groupNames, levelOf, packNames, parsePacks, setPackDir, withoutPack, type PackSound } from './src/packs';
import { FillState, describeFill, fillPalette } from './src/fill';
import { LAYER_NAMES, Layer, SHORTCUT_HELP, ShortcutAction, actionForKey } from './src/shortcuts';
import { createPedal } from './src/pedal';
import { GrooveMemory, THIN_NAMES, allGrooves, applyGroove, captureGroove, isUserGroove, rememberGroove, restoreGroove } from './src/grooves';
import { GROOVE_FILE_NAME, grooveFileText, loadGrooveFile, removeGroove, saveGroove, syncUserLibrary } from './src/grooveFile';
import { BACKUP_FILE_NAME, backupPluginSounds, backupText, keepFoundLoops, parseBackup, shareUrl } from './src/backup';
import { MIDI_ACTIONS, assignTrigger, clearTrigger, describeMidi, describeTrigger, idForMidi, isToggleAction, parseDoubleMap, parseHoldMap, parseMidiMap, setDouble, setHold, triggerKey } from './src/midicontrol';
import { levelText, mixerMessages, synthLevelMessages } from './src/mixer';
import { COLOR_NAMES, MAX_CHORDS, MODE_NAMES, PRESETS, STYLE_NAMES, chordLabel, presetsForMode } from './src/chords';
import { POOL_EVERY_CHOICES, POOL_MODE_NAMES, Pool, addLoopToPool, addLoopsToPool, deletePool, newPool, parsePools, removeLoopFromPool, renamePool, stringifyPools } from './src/pools';
import { ActionButton, HelpContext, Note, Section, SectionUiContext, Stepper, Toggle, afterRedraw, colors, refreshSoon } from './src/controls';
import { describePattern, patternText } from './src/euclid';
import { RHYTHMS, rhythmDescribe, rhythmText } from './src/rhythms';
import { STEP_STATE_NAMES, StepState, addUserRhythm, countOf, describeText, patternSteps, patternString, rotatedText, stepName, stepStateAt, withStep } from './src/stepedit';
import { engine, hasNativeEngine, onBeat, onEnded, onChordHold, onEnding, onMidiDevice, onMidiIn, onMotion, onPlugin, onRecording, onScene, testSweep } from './src/engine';
import {
  CONTOUR_NAMES,
  DANCER_MODE_NAMES,
  defaultDancer,
  START_NOTE_NAMES,
  DancerState,
  VIBRATO_MODE_NAMES,
  BREATH_CC_NAMES,
  PICK_NAMES,
  SCALES,
  START_NAMES,
  describePhrase,
  makePhrases,
  resolveScale,
} from './src/dancer';
import { ADVANCE_MODE_NAMES, ADVANCE_UNIT_NAMES, AdvanceRule, advanceBars, describeAdvance, pickTarget } from './src/advance';
import { journeyLength, lengthBreakdown, lengthSentence } from './src/journeylength';
import {
  BASS_KIND_NAMES,
  BREAKDOWN_NAMES,
  DrumBreakdown,
  MOTION_PRESET_NAMES,
  MotionNow,
  MotionRule,
  PAD_KIND_NAMES,
  describeMotion,
  motionPreset,
} from './src/motion';
import {
  ProfileRole,
  addCustomApp,
  allProfiles,
  ccName,
  getProfile,
  parseCustomApps,
  profileForChannel,
  profileIndex,
  profileNoteName,
  removeCustomApp,
  setCustomApps,
  stepDrumNote,
} from './src/profiles';
import { loadState, saveState } from './src/storage';
import { BeatCounter } from './src/BeatCounter';
import { Mandala } from './src/Mandala';
import { Diamond, GreekKey, Octagon, fonts } from './src/theme';
import { drumRings, partLook } from './src/rings';
import { layoutFor } from './src/layout';
import { focusSoon, makeReturnWatcher } from './src/focus';
import { PHASE_NAMES } from './src/wander';
import {
  NOISE_COLOR_NAMES,
  NOISE_SHAPE_HINTS,
  NOISE_SHAPE_NAMES,
  RECURRING_COLOR_NAMES,
  RECURRING_VARY_NAMES,
  RECURRING_WHEN_NAMES,
  RecurringState,
  TransitionSlot,
  eighthsText,
  isLeadIn,
  recurringSpacing,
} from './src/transitions';
import { Pager } from './src/Pager';
import { PluginEffects } from './src/PluginEffects';
import { PluginPage } from './src/PluginPage';
import { PLUGIN_PARTS, PluginChoice, PluginNews, PluginPart, PluginSlot, LUMBEAT_MODE_CC, LUMBEAT_SOUND_MODULE, addEffect, choosePlugin, modeToSend, editEffect, effectPlace, moveEffect, removeEffect, drumNoteMap, editPlugin, parsePlugins, pluginDrumNote, pluginLevels, pluginsJson, setPluginDrumNote, soundIdsIn } from './src/plugins';
import { loadPluginSounds, savePluginSound, tidyPluginSounds } from './src/pluginsounds';
import { TABS, TabBar, TabId, neighborTab, tabAnnouncement, tabIndex } from './src/tabs';

const KEEP_AWAKE_TAG = 'midibed-playing';
const UNREADABLE_FILE_NAME = 'MidiBed settings that did not load.json';
// Speak a short status after a user action. Kept off the main path and wrapped so a
// missing screen reader (tests, web) can never break the app.
function announceLater(message: string, delay = 400) {
  setTimeout(() => {
    try {
      AccessibilityInfo.announceForAccessibility(message);
    } catch {
      // ignore
    }
  }, delay);
}
const channelText = (v: number) => String(v + 1);
const barsText = (v: number) => (v === 0 ? 'off' : v === 1 ? '1 bar' : `${v} bars`);
const fxPercent = (v: number) => (v === 0 ? 'off' : `${v} percent`);
// The file system is only there on a phone build (jest has no native module): look it up carefully.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fsApi: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  fsApi = require('expo-file-system');
  setLoopDir(new fsApi.Directory(fsApi.Paths.document, 'loops').uri);
  setPackDir(new fsApi.Directory(fsApi.Paths.document, 'packs').uri);
} catch {
  fsApi = null;
}

// Open the share sheet for a file, and say so if the file is not there instead of sharing nothing.
function shareFile(uriOrPath: string) {
  const url = shareUrl(uriOrPath);
  try {
    if (fsApi && !new fsApi.File(url).exists) {
      announceLater('That file is not there any more. Save it again, then share it', 100);
      return;
    }
  } catch {
    // could not check: let the share sheet try
  }
  Share.share({ url }).catch(() => announceLater('The file could not be shared', 100));
}

const fadeText = (v: number) => (v === 0 ? 'none' : `${(v / 10).toFixed(1)} seconds`);

export default function App() {
  const [state, setState] = useState<BedState>(defaultState);
  const windowSize = useWindowDimensions();
  const { wide, side, mandala } = layoutFor(windowSize.width, windowSize.height);
  // Where VoiceOver is sent: Play when the app opens or comes back, the tab's heading after a three-finger swipe.
  const playRef = useRef<View>(null);
  const tabHeadingRef = useRef<View>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const programTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  // A scene switch is pushed to the engine "queued" so it lands on a bar line.
  const queueNextApply = useRef(false);
  const [queuedScene, setQueuedScene] = useState<number | null>(null);
  const [copyTarget, setCopyTarget] = useState(2);
  const [newAppName, setNewAppName] = useState('');
  // Names being typed for a new sound favorite, per sound slot.
  const [favNames, setFavNames] = useState<Record<number, string>>({});
  const [copyFrom, setCopyFrom] = useState<Record<number, number>>({});
  // The sound check (how an app picks its sounds): which slot, which test, whether it is waiting for your answer.
  const [probe, setProbe] = useState<{ slot: number; test: number; asked: boolean; summary: string } | null>(null);
  const probeTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Which layers are currently in their alternate state (reported by the engine).
  const [motionNow, setMotionNow] = useState<MotionNow>({ bass: false, pad: false, drums: false });
  const motionRef = useRef<MotionNow>({ bass: false, pad: false, drums: false });
  // Auto-advance news from the engine: bars left in this scene and the scene it will go to.
  const [advanceInfo, setAdvanceInfo] = useState({ barsLeft: 0, target: -1 });

  // Load saved settings once. Saving is held back until this finishes so the
  // defaults can never overwrite what is stored.
  useEffect(() => {
    loadState().then((r) => {
      setState(r.state);
      setReady(true);
      void tidyPluginSounds();
      if (r.status === 'ok') {
        // VoiceOver often starts in the status bar, where the two-finger double tap cannot reach the app.
        focusSoon(playRef);
        return;
      }
      // The settings would not load. They are kept aside; a copy also goes in the backup folder so it can be repaired.
      let copied = false;
      if (r.unreadable && fsApi) {
        try {
          const dir = new fsApi.Directory(fsApi.Paths.document, 'backup');
          dir.create({ intermediates: true, idempotent: true });
          const file = new fsApi.File(dir, UNREADABLE_FILE_NAME);
          file.create({ overwrite: true });
          file.write(r.unreadable);
          copied = true;
        } catch {
          // still kept in the app's own storage
        }
      }
      Alert.alert(
        'Your settings did not load',
        [
          r.status === 'previous'
            ? 'MidiBed has gone back to your settings from the last time it opened properly. Your latest changes may be missing.'
            : 'MidiBed has opened with its starting settings.',
          r.status === 'locked'
            ? 'To keep your own settings safe, nothing you change now will be saved. Close MidiBed completely and open it again.'
            : 'The settings that did not load have been kept, not deleted.',
          copied ? `A copy called ${UNREADABLE_FILE_NAME} is in the backup folder of the MidiBed folder in the Files app.` : '',
        ]
          .filter(Boolean)
          .join(' '),
        [{ text: 'OK', onPress: () => focusSoon(playRef) }],
      );
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => saveState(state), 400);
    return () => clearTimeout(t);
  }, [state, ready]);

  // Push every settings change to the native engine (it applies at the next
  // tick; musical timing never depends on this).
  const json = useMemo(() => toEngineJson(state), [state]);
  useEffect(() => {
    engine.applyConfig(json, queueNextApply.current);
    queueNextApply.current = false;
  }, [json]);

  // Always-current copy of the settings for event handlers that outlive a render.
  const latest = useRef(state);
  latest.current = state;
  const readyRef = useRef(false);
  readyRef.current = ready;
  const lastWarned = useRef('');

  // The engine needs every scene to be able to move on by itself. A short pause avoids
  // rebuilding them on every swipe of a stepper.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setScenes(sceneConfigsJson(state)), 300);
    return () => clearTimeout(t);
  }, [state, ready]);

  useEffect(() => {
    return onScene((e) => {
      setAdvanceInfo({ barsLeft: e.barsLeft, target: e.target });
      // Warn which scene is coming, a chosen number of bars before the scene moves on by itself.
      const ahead = latest.current.nextSceneAhead;
      if (ahead > 0 && e.reason === 'tick' && e.target >= 0 && e.barsLeft === ahead) {
        const key = `${e.index}>${e.target}`;
        if (lastWarned.current !== key) {
          lastWarned.current = key;
          announceLater(`Next, ${sceneLabel(latest.current, e.target)}`, 50);
        }
      } else if (e.barsLeft > ahead) {
        lastWarned.current = '';
      }
      if (e.reason === 'auto' && latest.current.activeScene !== e.index) {
        // Controls may come or go without a gesture: only act if the one VoiceOver is on disappears.
        refreshSoon(true);
        // The engine has already moved to this scene: follow it, without asking it to switch again.
        setState((s) => switchScene(s, e.index));
        if (latest.current.announce) announceLater(sceneLabel(latest.current, e.index), 100);
      }
    });
  }, []);

  // MIDI devices (a pedal) connecting and disconnecting. A disconnect is only announced if the same device has not
  // come back within a moment, so a Bluetooth blip does not chatter.
  const [deviceNames, setDeviceNames] = useState<string[]>([]);
  const pendingDisconnect = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  useEffect(() => {
    setDeviceNames(engine.midiDevices());
    return onMidiDevice((e) => {
      setDeviceNames(engine.midiDevices());
      const say = latest.current.midiControl.announceDevices;
      if (e.state === 'disconnected') {
        if (pendingDisconnect.current[e.name]) clearTimeout(pendingDisconnect.current[e.name]);
        pendingDisconnect.current[e.name] = setTimeout(() => {
          delete pendingDisconnect.current[e.name];
          if (say) announceLater(`${e.name} disconnected`, 0);
        }, 700);
      } else if (pendingDisconnect.current[e.name]) {
        // it was only a blip: back before anyone was told
        clearTimeout(pendingDisconnect.current[e.name]);
        delete pendingDisconnect.current[e.name];
      } else if (say) {
        announceLater(`${e.name} connected`, 0);
      }
    });
  }, []);

  // Back up and restore all the settings as a file (Setup > Back up and restore my settings).
  const [backupNote, setBackupNote] = useState('');
  const [backupPath, setBackupPath] = useState<string | null>(null);
  const backUpSettings = async () => {
    if (!fsApi) {
      setBackupNote('Backing up works in the app on the phone.');
      return;
    }
    try {
      const pluginSounds = await loadPluginSounds(soundIdsIn(latest.current));
      const dir = new fsApi.Directory(fsApi.Paths.document, 'backup');
      dir.create({ intermediates: true, idempotent: true });
      const file = new fsApi.File(dir, BACKUP_FILE_NAME);
      file.create({ overwrite: true });
      file.write(backupText(latest.current, new Date(), pluginSounds));
      setBackupPath(file.uri);
      setBackupNote(`Backed up. The file is called ${BACKUP_FILE_NAME}, in the backup folder of the MidiBed folder in the Files app.`);
      announceLater('Settings backed up', 100);
    } catch {
      setBackupNote('The backup could not be saved.');
      announceLater('The backup could not be saved', 100);
    }
  };
  const restoreSettings = async () => {
    if (!fsApi) {
      setBackupNote('Restoring works in the app on the phone.');
      return;
    }
    try {
      const picked = await fsApi.File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
      if (picked.canceled || !picked.result) return;
      const text = await picked.result.text();
      const parsed = parseBackup(text);
      if (!parsed) {
        setBackupNote('That file is not a MidiBed backup.');
        announceLater('That file is not a MidiBed backup', 100);
        return;
      }
      const loopsDir = new fsApi.Directory(fsApi.Paths.document, 'loops');
      const found = keepFoundLoops(parsed, (f: string) => new fsApi.File(loopsDir, f).exists);
      for (const [id, data] of Object.entries(backupPluginSounds(text))) await savePluginSound(id, data);
      setState(found.state);
      setBackupNote(
        found.before === 0
          ? 'Settings restored.'
          : `Settings restored. ${found.after} of ${found.before} loops in the library are on this phone. Copy the loops folder into this app's Files folder, or add the loops again, and the rest will appear.`,
      );
      announceLater('Settings restored', 100);
    } catch {
      setBackupNote('The backup could not be read.');
      announceLater('The backup could not be read', 100);
    }
  };
  const confirmRestore = () =>
    Alert.alert('Restore settings', 'Replace all the settings on this phone (journeys, scenes, favorites, pedal buttons and the rest) with those from a backup file?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Choose the file', onPress: () => void restoreSettings() },
    ]);

  // Recording a take as a MIDI file (Setup > Record a MIDI file).
  const [recState, setRecState] = useState<'off' | 'armed' | 'recording'>('off');
  const [recNote, setRecNote] = useState('');
  const [recPath, setRecPath] = useState<string | null>(null);
  useEffect(() => {
    return onRecording((e) => {
      if (e.state === 'armed') {
        setRecState('armed');
        setRecNote('Waiting for Play. The file will start on the first bar.');
      } else if (e.state === 'recording') {
        setRecState('recording');
        setRecNote('Recording.');
      } else {
        setRecState('off');
        if (e.state === 'saved') {
          setRecPath(e.path);
          setRecNote(`Saved, ${e.bars} ${e.bars === 1 ? 'bar' : 'bars'}.`);
        } else if (e.state === 'empty') {
          setRecNote('Nothing was played, so no file was saved.');
        } else if (e.state === 'failed') {
          setRecNote('The file could not be saved.');
        } else {
          setRecNote('Recording cancelled.');
        }
      }
      AccessibilityInfo.announceForAccessibility(
        e.state === 'saved' ? `Saved, ${e.bars} bars` : e.state === 'armed' ? 'Recording armed' : e.state === 'recording' ? 'Recording' : e.state === 'empty' ? 'Nothing recorded' : 'Recording off',
      );
    });
  }, []);

  // The engine ends a hold by itself when a scene starts or playback stops; keep the switch in step.
  useEffect(() => {
    return onChordHold((e) => {
      setState((s) => (s.chordHold === e.on ? s : { ...s, chordHold: e.on }));
      announceLater(e.on ? 'Holding this chord' : 'Chords moving on', 100);
    });
  }, []);

  useEffect(() => {
    const offEnding = onEnding((e) => setEndingBars(e.reason === 'end' ? 0 : e.barsLeft));
    const offEnded = onEnded(() => {
      setPlaying(false);
      motionRef.current = { bass: false, pad: false, drums: false };
      setMotionNow(motionRef.current);
      setAdvanceInfo({ barsLeft: 0, target: -1 });
      setEndingBars(null);
      if (latest.current.announce) announceLater('Ended', 100);
    });
    return () => {
      offEnding();
      offEnded();
    };
  }, []);

  useEffect(() => {
    return onMotion((e) => {
      const now = { bass: e.bass, pad: e.pad, drums: e.drums };
      const prev = motionRef.current;
      motionRef.current = now;
      setMotionNow(now);
      const st = latest.current;
      if (e.reason !== 'flip' || !st.announce) return;
      const words = describeMotion(now, { bassFollows: st.drone.follow, padSteadyFifths: padIsSteadyFifths(st.pad) }, st.motion.drums.style, {
        bass: st.motion.bass.kind,
        pad: st.motion.pad.kind,
      });
      const parts: string[] = [];
      if (now.bass !== prev.bass) parts.push(words.bass);
      if (now.pad !== prev.pad) parts.push(words.pad);
      if (now.drums !== prev.drums) parts.push(words.drums);
      if (parts.length > 0) announceLater(parts.join('. '), 100);
    });
  }, []);

  useEffect(() => {
    return onBeat(({ beat }) => {
      // A queued scene switch lands on beat 1 of a bar.
      if (beat === 1) setQueuedScene(null);
    });
  }, []);

  useEffect(() => {
    const watchReturn = makeReturnWatcher(() => focusSoon(playRef));
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') engine.reclaimKeys();
      // Leaving the app: save now rather than in a moment, in case iOS closes it.
      if (s === 'background' && readyRef.current) void saveState(latest.current);
      watchReturn(s);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (playing) {
      activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    } else {
      try {
        deactivateKeepAwake(KEEP_AWAKE_TAG);
      } catch {
        // ignore
      }
    }
  }, [playing]);

  // An orchestrated stop that is waiting: null = none, else the bars left (-1 = not known yet).
  const [endingBars, setEndingBars] = useState<number | null>(null);

  const resetAfterStop = () => {
    setPlaying(false);
    setState((s) => (s.stayHere || s.chordHold ? { ...s, stayHere: false, chordHold: false } : s));
    motionRef.current = { bass: false, pad: false, drums: false };
    setMotionNow(motionRef.current);
    setAdvanceInfo({ barsLeft: 0, target: -1 });
    setEndingBars(null);
  };

  /** Start, stop, or set an ending (the chosen type of stop). Returns what to say. */
  const togglePlay = (): string => {
    if (playing) {
      const style = latest.current.ending.style;
      if (style > 0 && endingBars === null) {
        engine.requestEnd(endingJson(latest.current.ending, packPlan(latest.current).ending));
        setEndingBars(-1);
        return endingSentence(style);
      }
      // No ending chosen, or one is already waiting: stop at once.
      engine.stop();
      resetAfterStop();
      return 'Stopped';
    }
    engine.applyConfig(json);
    engine.start();
    setPlaying(true);
    sendMixerLevels();
    return 'Playing';
  };

  // Tabs. A three-finger swipe (or the braille-keyboard equivalent) moves between them.
  const [tab, setTab] = useState<TabId>('live');
  // Which build is running (shown on the Setup tab; the install page shows the same number).
  const [buildText] = useState(() => engine.buildInfo() || 'not available here');
  const selectTab = (id: TabId, announce = false) => {
    setTab(id);
    engine.reclaimKeys();
    // After a three-finger swipe the control VoiceOver was on may be gone: land on the new tab's heading, which says
    // which tab it is.
    if (announce) focusSoon(tabHeadingRef, 400);
  };
  const handlePage = (direction: 'next' | 'previous') => selectTab(neighborTab(tab, direction), true);

  // VoiceOver "magic tap" (two-finger double tap, anywhere on the screen) starts or
  // stops playback. It is received by the native Pager view around the whole screen
  // (not an accessibility element, so every control inside stays reachable).
  const onMagicTap = () => {
    announceLater(togglePlay(), 300);
  };

  const patch = (p: Partial<BedState>) => setState((s) => ({ ...s, ...p }));

  // MidiWeave: two repeating, slowly changing melodic lines.
  const renderWeave = () => {
    const w = state.weave;
    return (
      <>
        <Section title="MidiWeave: where it goes">
          <Note>
            Hypnotic, strictly rhythmic melodic lines that repeat and change slowly, for flowing movement. Each line chooses its own sound: the Keys' electric piano, the FM voice below, or another app on a MIDI channel. On the Keys' piano a line uses the Keys' level, filter and effects.
          </Note>
          <Stepper label="Line 1 channel for another app" value={w.channel} onChange={(v) => patchWeave({ channel: v })} min={0} max={15} format={channelText} hint="The MIDI channel line 1 uses when its sound is set to another app" />
          <Stepper label="Line 2 channel for another app" value={w.channel2} onChange={(v) => patchWeave({ channel2: v })} min={0} max={15} format={channelText} hint="The MIDI channel line 2 uses when its sound is set to another app. Give it a different channel from line 1 so the two can have different sounds there" />
        </Section>
        <Section title="MidiWeave: what it plays">
          <Stepper
            label="MidiWeave pitches"
            value={w.pitch}
            onChange={(v) => patchWeave({ pitch: v })}
            min={0}
            max={WEAVE_PITCH_NAMES.length - 1}
            format={(v) => WEAVE_PITCH_NAMES[v]}
            hint="Scale only: the notes of the key's scale, good over a drone. Follow the chords: the notes of whichever chord is sounding. Saved in each scene"
          />
          <Stepper label="MidiWeave scale" value={w.scale} onChange={(v) => patchWeave({ scale: v })} min={0} max={SCALES.length - 1} format={(v) => SCALES[v].name} hint="Automatic picks a pentatonic scale to suit the mode. Used in scale only mode" />
          <Stepper label="MidiWeave lowest note" value={w.register} onChange={(v) => patchWeave({ register: v })} min={36} max={84} format={(v) => noteName(v)} hint="The key's note at or above this is the home note of the lines" />
        </Section>
        {w.lines.map((l, i) => (
          <Section key={i} title={`MidiWeave line ${i + 1}`} id={`MidiWeave line ${i + 1}`}>
            <Toggle label={`Line ${i + 1} on`} value={l.on} onChange={(v) => patchWeaveLine(i, { on: v })} hint={i === 1 ? 'The second line has its own loop length, so the two drift against each other. Switch it off to hear the first alone' : undefined} />
            {l.on && (
              <>
                <Stepper
                  label={`Line ${i + 1} plays on`}
                  value={l.sound}
                  onChange={(v) => patchWeaveLine(i, { sound: v })}
                  min={0}
                  max={WEAVE_SOUND_NAMES.length - 1}
                  format={(v) => WEAVE_SOUND_NAMES[v]}
                  hint="Which sound this line uses. The FM voice is MidiBed's own bell or pluck, set up below. Another app sends it out on this line's own channel, and its sounds are chosen under MidiWeave external synth"
                />
                <View accessible accessibilityLabel={`Line ${i + 1} summary`} accessibilityValue={{ text: describeLine(l) }}>
                  <Text style={styles.note}>{describeLine(l)}</Text>
                </View>
                <Stepper
                  label={`Line ${i + 1} rhythm`}
                  value={l.rhythm}
                  onChange={(v) => patchWeaveLine(i, { rhythm: v })}
                  min={0}
                  max={RHYTHMS.length - 1}
                  format={(v) => (v === 0 ? 'Euclidean spread (hits, steps, rotation)' : RHYTHMS[v].name)}
                  hint="A rhythm from the library brings its own length. The Euclidean spread uses the hits, length and rotation below"
                />
                {l.rhythm === 0 && (
                  <>
                    <Stepper label={`Line ${i + 1} length`} value={l.steps} onChange={(v) => patchWeaveLine(i, { steps: v })} min={4} max={32} format={(v) => `${v} sixteenth notes`} hint="How long the loop is. Different lengths on the two lines drift against each other" />
                    <Stepper label={`Line ${i + 1} notes`} value={l.hits} onChange={(v) => patchWeaveLine(i, { hits: v })} min={0} max={lineSteps(l)} hint="How many notes are spread through the loop" />
                  </>
                )}
                <Stepper label={`Line ${i + 1} rotation`} value={l.rotation} onChange={(v) => patchWeaveLine(i, { rotation: v })} min={0} max={Math.max(0, lineSteps(l) - 1)} />
                <Stepper label={`Line ${i + 1} octave`} value={l.octave} onChange={(v) => patchWeaveLine(i, { octave: v })} min={-1} max={2} format={(v) => (v === 0 ? 'at the lowest note' : v < 0 ? 'one octave down' : v === 1 ? 'one octave up' : 'two octaves up')} />
                <Stepper label={`Line ${i + 1} velocity`} value={l.velocity} onChange={(v) => patchWeaveLine(i, { velocity: v })} min={1} max={127} step={5} hint="How hard the notes are played. On the Keys piano this changes the tone more than the volume: use the line level for volume" />
                <Stepper label={`Line ${i + 1} level`} value={l.level} onChange={(v) => patchWeaveLine(i, { level: v })} min={0} max={100} step={5} bigStep={20} format={(v) => `${v} percent`} hint="How loud this line is, apart from the Keys or any other part. On the built-in sounds it is a true volume. For another app it lowers the note velocity, or use that app's own volume" />
                <Stepper label={`Line ${i + 1} note length`} value={l.length} onChange={(v) => patchWeaveLine(i, { length: v })} min={10} max={150} step={5} format={(v) => `${v} percent of the gap`} hint="Short is plucked and detached, long runs the notes together" />
                <Stepper label={`Line ${i + 1} melody range`} value={l.spread} onChange={(v) => patchWeaveLine(i, { spread: v })} min={3} max={12} format={(v) => `${v} scale steps`} hint="How far up the scale the melody wanders. A new melody is made when this changes" />
                <Stepper label={`Line ${i + 1} melody`} value={l.seed} onChange={(v) => patchWeaveLine(i, { seed: v })} min={1} max={9999} format={(v) => `number ${v}`} hint="Each number is a different tune on the same rhythm. Swipe up for a new one, down to go back" />
                <Stepper label={`Line ${i + 1} change every`} value={l.changeEvery} onChange={(v) => patchWeaveLine(i, { changeEvery: v })} min={0} max={32} format={(v) => (v === 0 ? 'never' : v === 1 ? 'every loop' : `${v} loops`)} hint="One small change at that interval: a note moves a step, or a note is moved, added or taken away" />
                {l.changeEvery > 0 && (
                  <>
                    <Stepper label={`Line ${i + 1} change chance`} value={l.changeChance} onChange={(v) => patchWeaveLine(i, { changeChance: v })} min={5} max={100} step={5} format={(v) => `${v} percent`} />
                    <Stepper label={`Line ${i + 1} goes home after`} value={l.returnAfter} onChange={(v) => patchWeaveLine(i, { returnAfter: v })} min={0} max={32} format={(v) => (v === 0 ? 'never' : `${v} changes`)} hint="After that many changes the line returns to its starting pattern, then drifts away again" />
                  </>
                )}
                <Stepper label={`Line ${i + 1} lock`} value={l.lock} onChange={(v) => patchWeaveLine(i, { lock: v })} min={0} max={100} step={5} format={(v) => (v >= 100 ? 'fully locked' : `${v} percent`)} hint="Fully locked never drifts on its own. Lower lets individual notes wander a step now and then, like a Turing machine" />
              </>
            )}
          </Section>
        ))}
        <Section title="MidiWeave: external synth">
          <Note>
            For a line set to play on another app: the app, its sound number, favorites and a way to find out how that app picks its sounds. Each line keeps its own favorites.
          </Note>
          {w.lines.some((l) => l.sound === 2) ? (
            w.lines.map((l, i) =>
              l.sound === 2 ? (
                <View key={i} style={styles.group}>
                  <Stepper
                    label={`Line ${i + 1} app`}
                    value={profileIndex(state.profiles[i === 0 ? 'weave1' : 'weave2'])}
                    onChange={(v) => patchProfile(i === 0 ? 'weave1' : 'weave2', allProfiles()[v].id)}
                    min={0}
                    max={allProfiles().length - 1}
                    format={(v) => allProfiles()[v].name}
                    hint="Which app this line is sent to. Add apps that are not listed on the Setup tab."
                  />
                  <ActionButton
                    flick
                    label={`Play line ${i + 1} test note`}
                    hint="Plays the home note for a moment on this line's channel, to check routing"
                    onPress={() => engine.sendNote(weaveLineChannel(state, i), state.weave.register, l.velocity, 1000)}
                  />
                  {renderSlot(state.sounds[5 + i], 5 + i)}
                </View>
              ) : null,
            )
          ) : (
            <Note>No line plays on another app yet. Set a line's "plays on" to Another app to choose sounds for it here.</Note>
          )}
        </Section>
        {renderPlugin('weave1')}
        {renderPlugin('weave2')}
        <Section title="MidiWeave: FM voice sound">
          <Note>
            The standalone FM voice: a plucked or bell-like sound of its own, for a line to play on. It is MidiBed's own sound, on its own MIDI channel, and shares its effects with MidiDancer's part.
          </Note>
          <Stepper
            label="FM voice preset"
            value={state.fmVoice.preset}
            onChange={(v) => patch({ fmVoice: applyFMVoicePreset(state.fmVoice, v) })}
            min={0}
            max={FM_VOICE_PRESETS.length - 1}
            format={(v) => FM_VOICE_PRESETS[v].name}
            hint="Sets every FM voice setting at once. Changing any setting yourself makes it Custom"
          />
          <Stepper label="FM voice level" value={state.fmVoice.level} onChange={(v) => patch({ fmVoice: setFMVoice(state.fmVoice, { level: v }) })} min={0} max={100} step={5} format={(v) => `${v} percent`} />
          <Stepper label="FM voice brightness" value={state.fmVoice.bright} onChange={(v) => patch({ fmVoice: setFMVoice(state.fmVoice, { bright: v }) })} min={0} max={100} step={5} format={(v) => `${v} percent`} hint="How bright the start of each note is. Zero is a pure, soft tone" />
          <Stepper label="FM voice notes ring for" value={state.fmVoice.decay} onChange={(v) => patch({ fmVoice: setFMVoice(state.fmVoice, { decay: v }) })} min={5} max={400} step={5} format={(v) => `${(v / 100).toFixed(2)} seconds`} hint="How long each note takes to die away" />
          <Stepper label="FM voice pluck" value={state.fmVoice.pluck} onChange={(v) => patch({ fmVoice: setFMVoice(state.fmVoice, { pluck: v }) })} min={2} max={300} step={2} format={(v) => `${(v / 100).toFixed(2)} seconds`} hint="How quickly the brightness fades after the start of a note. Short is a pluck, long is a bell" />
          <Stepper label="FM voice character" value={state.fmVoice.character} onChange={(v) => patch({ fmVoice: setFMVoice(state.fmVoice, { character: v }) })} min={0} max={1} format={(v) => FM_CHARACTER_NAMES[v]} hint="Pluck is clean and musical. Bell is glassy and slightly out of tune" />
          <Stepper label="FM voice shimmer speed" value={state.fmVoice.shimmer} onChange={(v) => patch({ fmVoice: setFMVoice(state.fmVoice, { shimmer: v }) })} min={1} max={80} format={(v) => `${(v / 10).toFixed(1)} per second`} />
          <Stepper label="FM voice octave" value={state.fmVoice.octave} onChange={(v) => patch({ fmVoice: setFMVoice(state.fmVoice, { octave: v }) })} min={-1} max={2} format={(v) => (v === 0 ? 'as played' : v < 0 ? 'one octave down' : v === 1 ? 'one octave up' : 'two octaves up')} />
          <Stepper label="FM voice MIDI channel" value={state.fmVoice.channel} onChange={(v) => patch({ fmVoice: { ...state.fmVoice, channel: v } })} min={0} max={15} format={channelText} hint="The channel a line uses to play the FM voice. Keep it a channel no other part uses" />
        </Section>
      </>
    );
  };

  // The FM layer (sizzle) section for the chord pad or the Keys.
  const renderFM = (which: 'pad' | 'keys') => {
    const fm = state.fmLayer[which];
    const name = which === 'pad' ? 'Chord pad' : 'Keys';
    const setFM = (change: Parameters<typeof setFMPart>[1]) => patch({ fmLayer: { ...state.fmLayer, [which]: setFMPart(fm, change) } });
    return (
      <Section inner title={`${name}: FM layer (sizzle)`}>
        <Note>
          A little FM air laid over the {name.toLowerCase()}'s own sound: a high, slightly out-of-tune sparkle that blooms in after each note and slowly pulses. It goes through this part's level, filter and effects. Keep the level low, it is meant as a touch. Built-in sound only.
        </Note>
        <Stepper
          label={`${name} FM layer preset`}
          value={fm.preset}
          onChange={(v) => patch({ fmLayer: { ...state.fmLayer, [which]: applyFMPreset(fm, v) } })}
          min={0}
          max={FM_PRESETS.length - 1}
          format={(v) => FM_PRESETS[v].name}
          hint="Sets every FM layer setting at once. Off switches the layer off. Changing any setting yourself makes it Custom"
        />
        <Stepper label={`${name} FM layer level`} value={fm.level} onChange={(v) => setFM({ level: v })} min={0} max={100} step={2} format={(v) => (v === 0 ? 'off' : `${v} percent`)} hint="How loud the sparkle is under the part's own sound. 0 switches the layer off" />
        {fm.level > 0 && (
          <>
            <Stepper label={`${name} FM sizzle`} value={fm.sizzle} onChange={(v) => setFM({ sizzle: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} hint="How much high sparkle there is. Low is a soft shine, high is a fizzy bell" />
            <Stepper label={`${name} FM shimmer speed`} value={fm.shimmer} onChange={(v) => setFM({ shimmer: v })} min={1} max={80} step={1} format={(v) => `${(v / 10).toFixed(1)} per second`} hint="How fast the sparkle pulses. Slow is a gentle breathing, fast is a shimmer" />
            <Stepper label={`${name} FM octave`} value={fm.octave} onChange={(v) => setFM({ octave: v })} min={-1} max={2} format={(v) => (v === 0 ? 'same octave' : v === -1 ? 'one octave down' : v === 1 ? 'one octave up' : 'two octaves up')} hint="Where the sparkle sits compared with the notes. Up gives air, the same octave gives thickness" />
            <Stepper label={`${name} FM bloom time`} value={fm.bloom} onChange={(v) => setFM({ bloom: v })} min={1} max={80} step={1} format={(v) => `${(v / 10).toFixed(1)} seconds`} hint="How long after a note starts the sparkle takes to arrive. Longer is a slower, softer bloom" />
          </>
        )}
      </Section>
    );
  };


  // Device profiles: names and shortcuts for the apps being driven (src/profiles.ts).
  const drumProfile = getProfile(state.profiles.drums);
  const droneProfile = getProfile(state.profiles.drone);
  const padProfile = getProfile(state.profiles.pad);
  const loopsProfile = getProfile(state.profiles.loops);
  const fadeProfile = [droneProfile, padProfile].find((p) => p.fadeCC !== undefined);
  setCustomApps(parseCustomApps(state.customApps));
  syncUserLibrary(state);
  const GROOVES = allGrooves();
  const patchProfile = (role: ProfileRole, id: string) =>
    setState((s) => ({ ...s, profiles: { ...s.profiles, [role]: id } }));
  const noteLabel = (n: number) => {
    const name = profileNoteName(drumProfile, n);
    return name ? `${n}, ${name}` : drumNoteLabel(n);
  };
  const slotProfile = (slotName: string) =>
    slotName === 'Bass drone' ? droneProfile : slotName === 'Percussion' ? drumProfile : padProfile;
  const patchDrum = (i: number, p: Partial<DrumState>) =>
    setState((s) => ({ ...s, drums: s.drums.map((d, k) => (k === i ? { ...d, ...p } : d)) }));
  const patchDrone = (p: Partial<BedState['drone']>) => setState((s) => ({ ...s, drone: { ...s.drone, ...p } }));
  const goToScene = (to: number) => {
    if (to === state.activeScene) return;
    const next = { ...switchScene(state, to), stayHere: false };
    // Only queue if the engine will actually receive a changed config.
    const queued = playing && toEngineJson(next) !== json;
    queueNextApply.current = queued;
    setState(next);
    setQueuedScene(queued ? to : null);
    const msg = queued ? `${sceneLabel(next, to)}, ${sceneChangeWhen(state.sceneChangeAt)}` : sceneLabel(next, to);
    announceLater(msg, 500);
  };

  // From a stop: go to a scene and start playing there. (The new settings are sent first, so the music begins in that scene.)
  const startAtScene = (to: number) => {
    const next = to === state.activeScene ? state : { ...switchScene(state, to), stayHere: false };
    if (next !== state) {
      queueNextApply.current = false;
      setState(next);
    }
    engine.applyConfig(toEngineJson(next));
    engine.start();
    setPlaying(true);
    sendMixerLevels();
    announceLater(`Playing, ${sceneLabel(next, to)}`, 300);
  };
  // Stay on this scene: the scene's own move-on (or end) is set aside until you change scene. Not the same as Freeze.
  const toggleStay = () => {
    const on = !state.stayHere;
    patch({ stayHere: on });
    announceLater(on ? `Staying on ${sceneLabel(state, state.activeScene)}` : `${sceneLabel(state, state.activeScene)} will move on as planned`, 150);
  };

  // Silence every drum pattern to build a groove up one part at a time; Undo brings the patterns back.
  const [silencedMemory, setSilencedMemory] = useState<DrumPatternMemory | null>(null);
  const silenceDrums = () => {
    setSilencedMemory(rememberDrumPatterns(latest.current));
    setState((s) => silenceDrumPatterns(s));
    announceLater('All drum patterns silent', 150);
  };
  const unsilenceDrums = () => {
    if (!silencedMemory) return;
    setState((s) => restoreDrumPatterns(s, silencedMemory));
    setSilencedMemory(null);
    announceLater('Drum patterns back', 150);
  };
  // A groove for the whole kit (src/grooves.ts); Undo brings the previous patterns and swing back.
  const [grooveIdx, setGrooveIdx] = useState(0);
  const [grooveMemory, setGrooveMemory] = useState<GrooveMemory | null>(null);
  const grooveSel = Math.min(grooveIdx, GROOVES.length - 1);
  const [grooveName, setGrooveName] = useState('');
  const [grooveNote, setGrooveNote] = useState('');
  const saveMyGroove = () => {
    const name = grooveName.trim() || `My groove ${GROOVES.filter((g) => isUserGroove(g)).length + 1}`;
    const g = captureGroove(latest.current, name);
    setState((s) => saveGroove(s, g));
    setGrooveName('');
    setGrooveNote(`Saved the groove ${g.name}. It is in the Groove list.`);
    announceLater(`Saved the groove ${g.name}`, 150);
    // Show it in the list once it is there.
    setTimeout(() => {
      const i = allGrooves().findIndex((x) => x.name === g.name);
      if (i >= 0) setGrooveIdx(i);
    }, 0);
  };
  const removeMyGroove = () => {
    const g = GROOVES[grooveSel];
    setState((s) => removeGroove(s, g.name));
    setGrooveNote(`Removed the groove ${g.name}.`);
    announceLater(`Removed the groove ${g.name}`, 150);
    setGrooveIdx(0);
  };
  // Grooves, rhythms and journeys from a file (Setup > Grooves and journeys from a file).
  const [fileNote, setFileNote] = useState('');
  const [grooveFilePath, setGrooveFilePath] = useState<string | null>(null);
  const loadGrooveFileFromPhone = async () => {
    if (!fsApi) {
      setFileNote('Loading a file works in the app on the phone.');
      return;
    }
    try {
      const picked = await fsApi.File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
      if (picked.canceled || !picked.result) return;
      const text = await picked.result.text();
      const r = loadGrooveFile(latest.current, text);
      if (r.ok) setState(r.state);
      setFileNote(r.summary);
      announceLater(r.summary, 100);
    } catch {
      setFileNote('The file could not be read.');
      announceLater('The file could not be read', 100);
    }
  };
  const saveGrooveFile = (which: 'grooves' | 'thisJourney' | 'allJourneys') => {
    if (!fsApi) {
      setFileNote('Saving a file works in the app on the phone.');
      return;
    }
    try {
      const st = latest.current;
      const text = grooveFileText(st, which === 'grooves' ? 'none' : which === 'thisJourney' ? [st.activeJourney] : 'all');
      const dir = new fsApi.Directory(fsApi.Paths.document, 'backup');
      dir.create({ intermediates: true, idempotent: true });
      const file = new fsApi.File(dir, GROOVE_FILE_NAME);
      file.create({ overwrite: true });
      file.write(text);
      setGrooveFilePath(file.uri);
      setFileNote(`Saved. The file is called ${GROOVE_FILE_NAME}, in the backup folder of the MidiBed folder in the Files app.`);
      announceLater('File saved', 100);
    } catch {
      setFileNote('The file could not be saved.');
      announceLater('The file could not be saved', 100);
    }
  };
  const applyKitGroove = () => {
    setGrooveMemory(rememberGroove(latest.current));
    setState((s) => applyGroove(s, grooveSel, s.grooveThin));
    announceLater(`Groove: ${GROOVES[grooveSel].name}`, 150);
  };
  const undoKitGroove = () => {
    if (!grooveMemory) return;
    setState((s) => restoreGroove(s, grooveMemory));
    setGrooveMemory(null);
    announceLater('Drum patterns back', 150);
  };
  const [copyWhat, setCopyWhat] = useState(0);
  const copySceneTo = (to: number) => {
    if (to === state.activeScene) return;
    setState((s) => copyScenePart(s, to, copyWhat));
    const what = copyWhat === 0 ? 'scene' : SCENE_COPY_PARTS[copyWhat].toLowerCase();
    announceLater(`Copied ${what} from scene ${state.activeScene + 1} to scene ${to + 1}`, 500);
  };

  // Journeys. Switching is queued to the next bar line, like scenes; the new tempo and key
  // arrive in the same configuration. The new journey's sound choices are sent to the synths.
  // A slot you never chose a sound for (Keys, MidiDancer, a MidiWeave line) is left alone when a journey changes.
  const sendJourneySounds = (s: BedState) => s.sounds.forEach((slot) => (slot.managed ? sendSound(slot) : undefined));
  const goToJourney = (to: number) => {
    if (to === state.activeJourney || to < 0 || to >= state.journeys.length) return;
    const next = { ...switchJourney(state, to), stayHere: false };
    const queued = playing && toEngineJson(next) !== json;
    queueNextApply.current = queued;
    setState(next);
    setQueuedScene(queued ? next.activeScene : null);
    sendJourneySounds(next);
    announceLater(queued ? `${next.journeyName}, starts at the next bar` : next.journeyName, 500);
  };
  const addJourney = () => {
    if (state.journeys.length >= MAX_JOURNEYS) {
      announceLater(`You can have up to ${MAX_JOURNEYS} journeys`, 300);
      return;
    }
    const next = newJourney(state);
    setState(next);
    announceLater(`New journey, ${next.journeyName}`, 500);
  };
  const [starterIndex, setStarterIndex] = useState(0);
  const addStarter = () => {
    if (state.journeys.length >= MAX_JOURNEYS) {
      announceLater(`You can have up to ${MAX_JOURNEYS} journeys`, 300);
      return;
    }
    const next = addStarterJourney(state, starterIndex);
    setState(next);
    announceLater(`Added ${next.journeyName}`, 500);
  };
  const copyJourney = () => {
    if (state.journeys.length >= MAX_JOURNEYS) {
      announceLater(`You can have up to ${MAX_JOURNEYS} journeys`, 300);
      return;
    }
    const next = duplicateJourney(state);
    setState(next);
    announceLater(`Copied to ${next.journeyName}`, 500);
  };
  const removeJourney = () => {
    if (state.journeys.length < 2) {
      announceLater('You need at least one journey', 300);
      return;
    }
    Alert.alert('Delete journey', `Delete ${state.journeyName} and all its scenes?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          const next = deleteJourney(state);
          setState(next);
          sendJourneySounds(next);
          announceLater(`Deleted. Now ${next.journeyName}`, 500);
        },
      },
    ]);
  };
  const goRelative = () => {
    const next = relativeKey(state);
    if (next === state) return;
    setState(next);
    announceLater(`${MODE_NAMES[next.harmony.mode]}, key ${noteName(keyRoot(next)).replace(/-?\d+$/, '')}. The same chords keep playing.`, 500);
  };

  const patchFxPart = (p: FxPart, change: Partial<FxPartState>) =>
    setState((s) => ({ ...s, fx: { ...s.fx, [p]: { ...s.fx[p], ...change } } }));
  const patchFade =(p: Partial<FadeState>) => setState((s) => ({ ...s, fade: { ...s.fade, ...p } }));
  const loopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendLoopChoice = (l: LoopsState) =>
    engine.sendProgramChange(l.channel, l.program, l.sendBank ? l.bankMSB : -1, l.sendBank ? l.bankLSB : -1, true);
  // Changing the loop choice sends it right away to audition, unless the loops are
  // already playing: then the engine sends it itself (once), so it is not doubled.
  const patchLoops = (p: Partial<LoopsState>, audition = false) => {
    const next = { ...state.loops, ...p };
    setState((s) => ({ ...s, loops: { ...s.loops, ...p } }));
    if (audition) {
      if (loopTimer.current) clearTimeout(loopTimer.current);
      loopTimer.current = setTimeout(() => {
        if (!(next.enabled && playing)) sendLoopChoice(next);
      }, 200);
    }
  };
  const patchPad = (p: Partial<PadState>) => setState((s) => ({ ...s, pad: { ...s.pad, ...p } }));
  const patchKeys = (p: Partial<KeysState>) => setState((s) => ({ ...s, keys: { ...s.keys, ...p } }));
  const patchWeave = (p: Partial<WeaveState>) => setState((s) => ({ ...s, weave: { ...s.weave, ...p } }));
  const patchWeaveLine = (i: number, p: Partial<WeaveLine>) =>
    setState((s) => ({ ...s, weave: { ...s.weave, lines: s.weave.lines.map((l, k) => (k === i ? { ...l, ...p } : l)) } }));
  const patchMotionRule = (layer: 'bass' | 'pad', p: Partial<MotionRule>) =>
    setState((s) => ({ ...s, motion: { ...s.motion, preset: 0, [layer]: { ...s.motion[layer], ...p } } }));
  const patchTransition = (which: 'entrance' | 'drumBreak' | 'drumReturn', p: Partial<TransitionSlot>) =>
    setState((s) => ({ ...s, transitions: { ...s.transitions, [which]: { ...s.transitions[which], ...p } } }));
  // Steppers that choose a sound pack and a group of it, for the transition, recurring and ending sounds.
  const renderPackPick = (word: string, packId: string, packGroup: string, change: (p: { packId: string; packGroup: string }) => void) => {
    const packs = packNames(parsePacks(state.packLib));
    const groups = groupNames(parsePacks(state.packLib), packId);
    return (
      <>
        <Stepper
          label={`${word}: sound pack`}
          value={Math.max(0, packs.indexOf(packId) + 1)}
          onChange={(v) => change({ packId: v <= 0 ? '' : packs[v - 1], packGroup: '' })}
          min={0}
          max={packs.length}
          format={(v) => (v === 0 ? (packs.length ? 'none chosen' : 'none added yet, see Setup') : packs[v - 1])}
          hint="Which pack the swell comes from. Add packs on the Setup tab"
        />
        <Stepper
          label={`${word}: sound group`}
          value={Math.max(0, groups.indexOf(packGroup) + 1)}
          onChange={(v) => change({ packId, packGroup: v <= 0 ? '' : groups[v - 1] })}
          min={0}
          max={groups.length}
          format={(v) => (v === 0 ? 'none chosen' : groups[v - 1])}
          hint="One sound from this group plays each time, never the same twice running, timed so its loudest part lands on the change. A sound whose loudest part comes late rises into the change; one that is loud at once plays on it"
        />
      </>
    );
  };
  const patchRecurring = (p: Partial<RecurringState>) => setState((s) => ({ ...s, recurring: { ...s.recurring, ...p } }));
  const toggleRecurringShape = (i: number, on: boolean) =>
    setState((s) => ({ ...s, recurring: { ...s.recurring, shapes: s.recurring.shapes.map((v, k) => (k === i ? on : v)) } }));
  const patchTransitionUse = (which: 'entrance' | 'drumBreak' | 'drumReturn' | 'recurring', on: boolean) =>
    setState((s) => ({ ...s, transitionUse: { ...s.transitionUse, [which]: on } }));
  const patchAdvance = (p: Partial<AdvanceRule>) => setState((s) => ({ ...s, advance: { ...s.advance, ...p } }));
  const patchBreakdown = (p: Partial<DrumBreakdown>) =>
    setState((s) => ({ ...s, motion: { ...s.motion, preset: 0, drums: { ...s.motion.drums, ...p } } }));
  const chooseMotionPreset = (idx: number) =>
    setState((s) => {
      const pr = motionPreset(idx);
      return pr ? { ...s, motion: pr } : { ...s, motion: { ...s.motion, preset: 0 } };
    });
  const patchFill = (p: Partial<FillState>) => setState((s) => ({ ...s, fill: { ...s.fill, ...p } }));
  const patchDancer = (p: Partial<DancerState>) => setState((s) => ({ ...s, dancer: { ...s.dancer, ...p } }));
  const patchHarmony = (p: Partial<HarmonyState>) => setState((s) => ({ ...s, harmony: { ...s.harmony, ...p } }));
  // Editing the chords by hand turns the preset label into "Custom".
  const setDegree = (i: number, v: number) =>
    setState((s) => ({
      ...s,
      harmony: { ...s.harmony, preset: 0, degrees: s.harmony.degrees.map((d, k) => (k === i ? v : d)) },
    }));
  const setColor = (i: number, v: number) =>
    setState((s) => ({
      ...s,
      harmony: { ...s.harmony, preset: 0, colors: s.harmony.colors.map((c, k) => (k === i ? v : c)) },
    }));
  const choosePreset = (idx: number) =>
    setState((s) => {
      const pr = PRESETS[idx];
      if (idx === 0 || !pr) return { ...s, harmony: { ...s.harmony, preset: 0 } };
      const degrees = Array.from({ length: MAX_CHORDS }, (_, k) => pr.degrees[k] ?? s.harmony.degrees[k] ?? 1);
      return { ...s, harmony: { ...s.harmony, preset: idx, degrees, colors: Array(MAX_CHORDS).fill(0), count: pr.degrees.length } };
    });
  // What happens next in this scene. While stopped, or before the engine has said, work out the
  // target here (a random one cannot be known yet).
  const advanceTargetShown =
    advanceInfo.target >= 0
      ? advanceInfo.target
      : state.advance.mode === 3
        ? -1
        : pickTarget(state.advance, state.activeScene, state.scenes.length, 0);
  const advanceSentence = state.chordHold
    ? 'Holding this chord. The scene waits and carries on when you let go'
    : state.stayHere
    ? 'Staying on this scene until you change it. Long press its pedal button again to let it move on'
    : describeAdvance(
    state.advance,
    advanceBars(state.advance, state.harmony),
    advanceInfo.barsLeft,
    advanceTargetShown,
    state.frozen,
    playing,
  );
  // How long this journey plays, from the scene that is on now (the live scene's settings stand in for its saved copy).
  const lengthLabel = (i: number) => sceneLabel(state, i).toLowerCase();
  const lengthScenes = state.scenes.map((sc, i) =>
    i === state.activeScene ? { advance: state.stayHere ? { ...state.advance, mode: 0 } : state.advance, harmony: state.harmony } : { advance: sc.advance, harmony: sc.harmony },
  );
  const journeyLen = journeyLength(lengthScenes, state.activeScene);
  const journeyLengthSentence = lengthSentence(journeyLen, state.bpm, lengthLabel);
  const journeyLengthDetail = lengthBreakdown(journeyLen, state.bpm, lengthLabel);
  const motionWords = describeMotion(
    motionNow,
    { bassFollows: state.drone.follow, padSteadyFifths: padIsSteadyFifths(state.pad) },
    state.motion.drums.style,
    { bass: state.motion.bass.kind, pad: state.motion.pad.kind },
  );
  const motionSummary =
    [
      state.motion.bass.baseBars > 0 ? motionWords.bass : '',
      state.motion.pad.baseBars > 0 ? motionWords.pad : '',
      state.motion.drums.baseBars > 0 ? motionWords.drums : '',
    ]
      .filter(Boolean)
      .join('. ') || 'Nothing in this scene is set to change by itself';
  const harmonySummary = state.harmony.degrees
    .slice(0, state.harmony.count)
    .map((d, i) => chordLabel(keyRoot(state), state.harmony.mode, d, 0, state.harmony.colors[i] ?? 0))
    .join(', then ');
  const patchWanderer = (i: number, p: Partial<WandererState>) =>
    setState((s) => ({ ...s, wanderers: s.wanderers.map((w, k) => (k === i ? { ...w, ...p } : w)) }));

  // An app that switches banks with MSB only (the J6) is not sent a bank LSB at all.
  const slotChannel = (s: BedState, name: string): number =>
    name === 'Bass drone'
      ? s.drone.channel
      : name === 'Percussion'
        ? (s.drums[0]?.channel ?? 9)
        : name === 'Keys'
          ? s.keys.channel
          : name === 'MidiDancer'
            ? s.dancer.channel
            : name === 'MidiWeave line 1'
              ? weaveLineChannel(s, 0)
              : name === 'MidiWeave line 2'
                ? weaveLineChannel(s, 1)
                : s.pad.channel;
  const sendSound = (slot: SoundSlot) => {
    const s = latest.current;
    const profile = getProfile(slotProfileId(s, slot.name));
    // An app that counts its sounds by bank MSB and program only is not sent an LSB.
    const usesLSB = profile.bankUsesLSB !== false && soundModeFor(s.soundModes, profile) !== 1;
    engine.sendProgramChange(slotChannel(s, slot.name), slot.program, slot.sendBank ? slot.bankMSB : -1, slot.sendBank && usesLSB ? slot.bankLSB : -1);
  };

  // Changing a sound sends Program Change right away (after a short pause so
  // swiping quickly through programs doesn't flood the receiving app).
  const patchSoundFavorites = (i: number, favorites: string) =>
    setState((s) => ({ ...s, sounds: s.sounds.map((x, k) => (k === i ? { ...x, favorites } : x)) }));

  const patchSound = (i: number, p: Partial<SoundSlot>) => {
    const next = { ...state.sounds[i], ...p, managed: true };
    setState((s) => ({ ...s, sounds: s.sounds.map((x, k) => (k === i ? next : x)) }));
    if (programTimers.current[i]) clearTimeout(programTimers.current[i]);
    programTimers.current[i] = setTimeout(() => sendSound(next), 200);
  };

  // The built-in drum sounds: send each drum's type and settings whenever they change.
  // Sound packs: which groups of recorded sounds the drums use (loaded by the engine in the background), and each drum's group.
  const packLibrary = parsePacks(state.packLib);
  const packEngine = packPlan(state);
  const packsText = JSON.stringify({ groups: packEngine.groups });
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setPacks(packsText), 60);
    return () => clearTimeout(t);
  }, [packsText, ready]);
  const drumVoicesText = drumVoicesJson(state.drums, packEngine.drumGroup);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setDrumVoices(drumVoicesText), 80);
    return () => clearTimeout(t);
  }, [drumVoicesText, ready]);


  // The built-in bass voice: send its on/off and settings whenever they change (and at Play).
  const bassJson = bassVoiceJson(state.bassVoice);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setBassVoice(bassJson), 80);
    return () => clearTimeout(t);
  }, [bassJson, ready]);

  // The Keys' electric piano: send its type and sound controls whenever they change.
  const keysVoiceJsonText = keysVoiceJson(state.keysVoice);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setKeysVoice(keysVoiceJsonText), 80);
    return () => clearTimeout(t);
  }, [keysVoiceJsonText, ready]);

  // The standalone FM voice: send it whenever it changes.
  const fmVoiceJsonText = fmVoiceJson(state.fmVoice);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setFMVoice(fmVoiceJsonText), 80);
    return () => clearTimeout(t);
  }, [fmVoiceJsonText, ready]);

  // The FM layer (sizzle) on the pad and the keys: send it whenever it changes.
  const fmLayerJsonText = fmLayerJson(state.fmLayer);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setFMLayer(fmLayerJsonText), 80);
    return () => clearTimeout(t);
  }, [fmLayerJsonText, ready]);

  // The chord pad's sound shape: send it whenever it changes.
  const padVoiceJsonText = padVoiceJson(state.padVoice);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setPadVoice(padVoiceJsonText), 80);
    return () => clearTimeout(t);
  }, [padVoiceJsonText, ready]);

  // Chord changes that start a little early: send it whenever it changes.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setChordLead(state.chordLead), 80);
    return () => clearTimeout(t);
  }, [state.chordLead, ready]);
  useEffect(() => {
    if (!ready) return;
    engine.setChordHold(state.chordHold);
  }, [state.chordHold, ready]);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setBassLead(state.bassLead), 80);
    return () => clearTimeout(t);
  }, [state.bassLead, ready]);

  // The live link to a recording program: send the settings whenever they change.
  const networkJsonText = networkJson(state.network);
  useEffect(() => {
    if (!ready) return;
    engine.setNetwork(networkJsonText);
  }, [networkJsonText, ready]);
  const [netNote, setNetNote] = useState('');

  // The built-in effects (Ugly FX): send the settings whenever they or the tempo change (the delay follows the tempo).
  const fxJson = uglyFxJson(state.fx, state.bpm);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => engine.setFX(fxJson), 80);
    return () => clearTimeout(t);
  }, [fxJson, ready]);

  // Filter presets: the built-in sound gets the full preset (low-pass, high-pass or band-pass). Another app can only
  // be moved on its cutoff and resonance (CC 74 and 71), so only the low-pass presets reach it, in a few small steps
  // over the glide time. (This is a control gesture, not musical timing: the engine does not depend on it.)
  const filterJson = filterTargetsJson(state);
  // A plugin that has just been loaded, or whose filter is now a different one, needs the preset sent again.
  const [pluginNews, setPluginNews] = useState<Record<number, PluginNews>>({});
  const pluginFilters = JSON.stringify(Object.values(pluginNews).map((n) => n.filters ?? ''));
  useEffect(() => {
    if (!ready) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const t0 = setTimeout(() => {
      engine.setFilter(filterJson);
      const st = latest.current;
      const preset = FILTER_PRESETS[Math.max(0, Math.min(FILTER_PRESETS.length - 1, st.filterPreset))];
      if (preset.mode !== 1) return;
      const cutoff = hzToCc(preset.hz);
      const reso = Math.round(Math.max(0, Math.min(1, preset.res / 100)) * 127);
      const steps = 8;
      const glideMs = (Math.max(0, st.filterGlide) * 60000) / Math.max(30, st.bpm);
      moduleChannels(st).forEach((chs, part) => {
        if (!focusIncludes(st.filterFocus, part)) return;
        chs.forEach((ch) => {
          for (let i = 1; i <= steps; i++) {
            timers.push(
              setTimeout(() => {
                engine.sendControlChange(ch, 74, Math.round(cutoff), false);
                engine.sendControlChange(ch, 71, reso, false);
              }, (glideMs * i) / steps),
            );
          }
        });
      });
    }, 80);
    return () => {
      clearTimeout(t0);
      timers.forEach(clearTimeout);
    };
  }, [filterJson, state.filterPreset, state.filterFocus, state.filterGlide, state.bpm, ready, pluginFilters]);

  // The built-in sound's output mode: stereo, or mono to both sides, or to one side only.
  useEffect(() => {
    if (!ready) return;
    engine.setOutputMode(state.outputMode);
  }, [state.outputMode, ready]);

  // Plugins on the parts. The engine gets them again whenever the choice, a saved sound or a drum's note changes; while a
  // journey switch waits for its bar line, it only gets the new ones ready.
  const pluginSet = parsePlugins(state.plugins);
  const [pluginChoices, setPluginChoices] = useState<PluginChoice[] | null>([]);
  const pluginChosen = useRef({ at: 0, name: '' });
  const [effectChoices, setEffectChoices] = useState<PluginChoice[] | null>([]);
  const lookForPlugins = () => {
    setPluginChoices(null);
    setEffectChoices(null);
    engine
      .findEffects()
      .then(setEffectChoices)
      .catch(() => setEffectChoices([]));
    engine
      .findPlugins()
      .then(setPluginChoices)
      .catch(() => setPluginChoices([]));
  };
  useEffect(() => {
    return onPlugin((e) => {
      refreshSoon(true);
      setPluginNews((all) => ({ ...all, [e.part]: e }));
      const mode = e.state === 'ready' ? modeToSend(latest.current, e.part) : null;
      // a moment later, so that the sound it has just been given does not undo it
      if (mode !== null) setTimeout(() => modeToSend(latest.current, e.part) !== null && engine.sendPluginControl(e.part, LUMBEAT_MODE_CC, mode), 500);
      if (e.state === 'trouble' && e.message) announceLater(e.message, 100);
      else if (e.state === 'ready' && e.name === pluginChosen.current.name && Date.now() - pluginChosen.current.at < 30000) {
        pluginChosen.current.at = 0;
        announceLater(`${e.name} is ready`, 100);
      }
    });
  }, []);
  // Only looked at once somebody opens the Parts tab: looking can be slow.
  const lookedForPlugins = useRef(false);
  useEffect(() => {
    if (tab !== 'parts' || lookedForPlugins.current) return;
    lookedForPlugins.current = true;
    lookForPlugins();
  }, [tab]);
  const pluginKey = JSON.stringify([PLUGIN_PARTS.map((p) => pluginSet[p] && { ...pluginSet[p], level: 0 }), drumNoteMap(state)]);
  const pluginRun = useRef(0);
  useEffect(() => {
    if (!ready) return;
    const run = ++pluginRun.current;
    const s = latest.current;
    const ids = Object.values(parsePlugins(s.plugins)).flatMap((p) => (p ? [p, ...p.effects] : []).map((o) => o.soundId).filter(Boolean));
    loadPluginSounds(ids).then((sounds) => {
      if (run === pluginRun.current) engine.setPlugins(pluginsJson(s, sounds));
    });
  }, [pluginKey, ready]);
  const pluginLevelKey = JSON.stringify(pluginLevels(state));
  useEffect(() => {
    if (!ready) return;
    (JSON.parse(pluginLevelKey) as number[]).forEach((v, i) => engine.setPluginLevel(i, v));
  }, [pluginLevelKey, ready]);
  // A plugin's sound is saved a moment after the last change to it, into the journey it was changed in.
  const soundTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const savePluginSoundSoon = (p: PluginPart, effect?: number) => {
    const journey = latest.current.activeJourney;
    const place = effect === undefined ? PLUGIN_PARTS.indexOf(p) : effectPlace(p, effect);
    if (soundTimers.current[place]) clearTimeout(soundTimers.current[place]);
    soundTimers.current[place] = setTimeout(async () => {
      const sound = await engine.takePluginSound(place).catch(() => null);
      if (!sound) return;
      await savePluginSound(sound.id, sound.data);
      setState((s) => {
        if (s.activeJourney !== journey) return s;
        return effect === undefined ? editPlugin(s, p, { soundId: sound.id }) : editEffect(s, p, effect, { soundId: sound.id });
      });
    }, 700);
  };
  const pluginTest = (p: PluginPart) => {
    const n = PLUGIN_PARTS.indexOf(p);
    const s = latest.current;
    if (p === 'bass') engine.sendNote(s.drone.channel, keyRoot(s), s.drone.velocity, 1500, n);
    else if (p === 'pad') padChords(s)[0]?.forEach((note) => engine.sendNote(s.pad.channel, note, s.pad.velocity, 1500, n));
    else if (p === 'keys') keysChords(s)[0]?.forEach((note) => engine.sendNote(s.keys.channel, note, s.keys.velocity, 1500, n));
    else if (p === 'dancer') engine.sendNote(s.dancer.channel, s.dancer.register, s.dancer.velocity, 1000, n);
    else if (p === 'drums') engine.sendNote(s.drums[0].channel, s.drums[0].note, s.drums[0].velocity, 200, n);
    else {
      const i = p === 'weave1' ? 0 : 1;
      engine.sendNote(weaveLineChannel(s, i), s.weave.register, s.weave.lines[i].velocity, 1000, n);
    }
  };
  const renderPlugin = (p: PluginPart) => (
    <PluginPage
      key={p}
      part={p}
      slot={pluginSet[p]}
      news={pluginNews[PLUGIN_PARTS.indexOf(p)]}
      choices={pluginChoices}
      onLook={lookForPlugins}
      onChoose={(choice) => {
        pluginChosen.current = { at: choice ? Date.now() : 0, name: choice?.name ?? '' };
        if (soundTimers.current[PLUGIN_PARTS.indexOf(p)]) clearTimeout(soundTimers.current[PLUGIN_PARTS.indexOf(p)]);
        setState((s) => choosePlugin(s, p, choice));
        announceLater(choice ? `Loading ${choice.name}` : 'Built-in sound', 100);
      }}
      onLevel={(level) => setState((s) => editPlugin(s, p, { level }))}
      onChannel={(channel) => setState((s) => editPlugin(s, p, { channel }))}
      onSoundModule={(on) => {
        setState((s) => editPlugin(s, p, { soundModule: on }));
        engine.sendPluginControl(PLUGIN_PARTS.indexOf(p), LUMBEAT_MODE_CC, on ? LUMBEAT_SOUND_MODULE : 0);
      }}
      onSoundChanged={() => savePluginSoundSoon(p)}
      onTest={() => pluginTest(p)}
      effects={
        <PluginEffects
          part={p}
          effects={pluginSet[p]?.effects ?? []}
          news={pluginNews}
          choices={effectChoices}
          onAdd={(choice) => {
            pluginChosen.current = { at: Date.now(), name: choice.name };
            setState((s) => addEffect(s, p, choice));
            announceLater(`Loading ${choice.name}`, 100);
          }}
          onRemove={(e) => {
            const place = effectPlace(p, e.id);
            if (soundTimers.current[place]) clearTimeout(soundTimers.current[place]);
            setState((s) => removeEffect(s, p, e.id));
            announceLater(`${e.name} removed`, 100);
          }}
          onSwitch={(e, on) => setState((s) => editEffect(s, p, e.id, { on }))}
          onMove={(e, to) => setState((s) => moveEffect(s, p, e.id, to))}
          onSoundChanged={(e) => savePluginSoundSoon(p, e.id)}
        />
      }
    >
      {p === 'drums' && pluginSet.drums ? renderPluginDrumNotes(pluginSet.drums) : null}
    </PluginPage>
  );
  // Which note the drum plugin plays for each of MidiBed's drums. Changing one plays it, so the right sound is found by ear.
  const renderPluginDrumNotes = (plugin: PluginSlot) => {
    const rows = state.drums.flatMap((d) => {
      const row = { name: d.name, channel: d.channel, sent: d.note, velocity: d.velocity };
      return d.name === 'Hat' ? [row, { ...row, name: 'Open hat', sent: d.openNote ?? 46 }] : [row];
    });
    const hit = (row: (typeof rows)[number]) => engine.sendNote(row.channel, row.sent, Math.max(80, row.velocity), 200, PLUGIN_PARTS.indexOf('drums'));
    return (
      <Section inner title={`${plugin.name}: drum notes`}>
        <Note>These start as the standard MIDI drum notes. Changing one plays it. They are remembered for this plugin only: the built-in drums and other apps keep their own notes.</Note>
        {rows.map((row) => (
          <React.Fragment key={row.name}>
            <Stepper
              label={`${row.name} note`}
              value={pluginDrumNote(state, plugin, row.name)}
              min={0}
              max={127}
              bigStep={12}
              format={drumNoteLabel}
              onChange={(v) => {
                setState((s) => setPluginDrumNote(s, plugin, row.name, v));
                setTimeout(() => hit(row), 250);
              }}
            />
            <ActionButton flick label={`Play ${row.name}`} onPress={() => hit(row)} />
          </React.Fragment>
        ))}
      </Section>
    );
  };

  // Mixer: send every part's level as a volume control (only when 'Send levels' is on).
  const sendMixerLevels = () => {
    const s = latest.current;
    // the built-in sound always hears the levels; other apps only when "Send levels" is on
    synthLevelMessages(s).forEach((m) => engine.setSynthLevel(m.channel, m.value));
    mixerMessages(s, getProfile(s.profiles.loops).loopVolumeCC).forEach((m) =>
      engine.sendControlChange(m.channel, m.cc, m.value, m.loops),
    );
  };
  const mixerKey = JSON.stringify([
    state.mixer,
    state.drone.channel,
    state.pad.channel,
    state.dancer.channel,
    state.drums.map((d) => d.channel),
    state.loops.channel,
    state.profiles.loops,
  ]);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(sendMixerLevels, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mixerKey, ready]);

  // Keyboard shortcuts (see src/shortcuts.ts). The same key twice within a moment counts once.
  const lastKey = useRef({ key: '', at: 0 });
  // Typing into a text field must not run actions: while one has the focus, keys are left to it.
  const isTyping = () => {
    try {
      return !!(TextInput as unknown as { State?: { currentlyFocusedInput?: () => unknown } }).State?.currentlyFocusedInput?.();
    } catch {
      return false;
    }
  };
  const onShortcutKey = (key: string, shift = false) => {
    if (isTyping()) return;
    setLastKeyText(`${shift ? key.toUpperCase() : key}${shift ? ' (capital or shift)' : ''}`);
    if (!state.shortcuts) return;
    const now = Date.now();
    if (key === lastKey.current.key && now - lastKey.current.at < 150) return;
    lastKey.current = { key, at: now };
    let action = actionForKey(key, shift);
    if (!action) return;
    // O arms a solo: the next layer key solos that layer instead of switching it.
    if (action.type === 'layer' && now - soloArmedAt.current < 2500) {
      soloArmedAt.current = 0;
      action = { type: 'solo', layer: action.layer };
    }
    runAction(action);
  };

  // Perform one action (from a key, or from a MIDI controller).
  const runAction = (action: ShortcutAction) => {
    const now = Date.now();
    const sceneCount = state.scenes.length;
    switch (action.type) {
      case 'scene':
        if (action.index < sceneCount) goToScene(action.index);
        break;
      case 'nextScene':
        goToScene((state.activeScene + 1) % sceneCount);
        break;
      case 'prevScene':
        goToScene((state.activeScene + sceneCount - 1) % sceneCount);
        break;
      case 'nextJourney':
        goToJourney((state.activeJourney + 1) % state.journeys.length);
        break;
      case 'prevJourney':
        goToJourney((state.activeJourney + state.journeys.length - 1) % state.journeys.length);
        break;
      case 'playStop':
        onMagicTap();
        break;
      case 'sceneStart':
        if (action.index >= sceneCount) break;
        if (!playing) startAtScene(action.index);
        else if (action.index === state.activeScene) toggleStay();
        else goToScene(action.index);
        break;
      case 'stopOnly':
        if (playing) onMagicTap();
        break;
      case 'stay':
        if (playing) toggleStay();
        break;
      case 'chordHold':
        // The engine announces when the hold really starts or ends (on a bar line).
        if (playing) patch({ chordHold: !state.chordHold });
        break;
      case 'solo':
        setSolo(state.solo === action.layer ? null : action.layer);
        break;
      case 'armSolo':
        soloArmedAt.current = now;
        announceLater('Solo: press a part key', 100);
        break;
      case 'clearSolo':
        setSolo(null);
        break;
      case 'freeze':
        patch({ frozen: !state.frozen });
        announceLater(state.frozen ? 'Unfrozen' : 'Frozen', 150);
        break;
      case 'panic':
        engine.panic();
        announceLater('All notes off', 150);
        break;
      case 'fill':
        engine.playFill();
        announceLater('Fill', 100);
        break;
      case 'filterHold':
        patch({ filterHold: !state.filterHold });
        announceLater(state.filterHold ? 'Filters moving' : 'Filters held', 150);
        break;
      case 'filterPreset': {
        const next = nextFilterPreset(state.filterPreset);
        patch({ filterPreset: next });
        announceLater(`Filter: ${FILTER_PRESETS[next].name}`, 150);
        break;
      }
      case 'lane': {
        const on = !state.lanes[action.index]?.on;
        patchLane(action.index, { on });
        announceLater(`Lane ${action.index + 1} ${on ? 'on' : 'off'}`, 150);
        break;
      }
      case 'sceneChangeAt': {
        const next = nextSceneChangeAt(state.sceneChangeAt);
        patch({ sceneChangeAt: next });
        announceLater(`Scenes change at: ${SCENE_CHANGE_NAMES[next].toLowerCase()}`, 150);
        break;
      }
      case 'filterFocus': {
        const next = nextFilterFocus(state.filterFocus);
        patch({ filterFocus: next });
        announceLater(`Filter goes to: ${FILTER_FOCUS_NAMES[next].toLowerCase()}`, 150);
        break;
      }
      case 'keyboardActions': {
        const on = !state.shortcuts;
        patch({ shortcuts: on });
        announceLater(`Keyboard shortcuts ${on ? 'on' : 'off'}`, 100);
        break;
      }
      case 'stopStyle': {
        const next = nextStopStyle(state.ending.style);
        patch({ ending: { ...state.ending, style: next } });
        announceLater(`Stop style: ${STOP_STYLE_NAMES[next]}`, 100);
        break;
      }
      case 'layer': {
        const name = LAYER_NAMES[action.layer];
        let on: boolean;
        if (action.layer === 'bass') {
          on = !state.drone.enabled;
          patchDrone({ enabled: on });
        } else if (action.layer === 'pad') {
          on = !state.pad.enabled;
          patchPad({ enabled: on });
        } else if (action.layer === 'weave') {
          on = !state.weave.enabled;
          patchWeave({ enabled: on });
        } else if (action.layer === 'keys') {
          on = !state.keys.enabled;
          patchKeys({ enabled: on });
        } else if (action.layer === 'dancer') {
          on = !state.dancer.enabled;
          patchDancer({ enabled: on });
        } else if (action.layer === 'drums') {
          on = !state.percussion;
          patch({ percussion: on });
        } else if (action.layer === 'player') {
          on = !state.playerOn;
          patch({ playerOn: on });
        } else {
          on = !state.loops.enabled;
          patchLoops({ enabled: on });
        }
        announceLater(`${name} ${on ? 'on' : 'off'}`, 150);
        break;
      }
    }
  };

  // ---- MIDI controller (a foot pedal): learn a message for an action, then run it when it arrives.
  const [learnIdx, setLearnIdx] = useState(0);
  // The actions a double press or a hold can do: every action except the button's own (a button cannot trigger itself, so
  // leaving it in the list made the stepper stick there).
  const otherActions = () => MIDI_ACTIONS.filter((a) => a.id !== MIDI_ACTIONS[learnIdx].id);
  const [learning, setLearning] = useState(false);
  const learningRef = useRef<string | null>(null);
  const [lastMidiText, setLastMidiText] = useState('none yet');
  const runActionRef = useRef(runAction);
  runActionRef.current = runAction;
  const pedalRef = useRef(
    createPedal({
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      run: (actionId) => {
        const d = MIDI_ACTIONS.find((a) => a.id === actionId);
        if (d) runActionRef.current(d.action);
      },
    }),
  );
  useEffect(() => {
    return onMidiIn((m) => {
      setLastMidiText(describeMidi(m));
      const s = latest.current;
      if (learningRef.current) {
        const id = learningRef.current;
        if (m.kind !== 'pc' && m.value === 0) return; // wait for the press, not the release
        learningRef.current = null;
        setLearning(false);
        setState((st) => ({ ...st, midiControl: { ...st.midiControl, map: assignTrigger(st.midiControl.map, id, m) } }));
        announceLater(`Learned ${describeMidi(m)}`, 100);
        return;
      }
      if (!s.midiControl.enabled) return;
      const trig = triggerKey(m);
      // A release (a button let go): a button waiting to see whether it is a tap or a hold runs its tap now.
      if (m.kind !== 'pc' && m.value === 0) {
        if (s.midiControl.channel < 0 || m.channel === s.midiControl.channel) pedalRef.current.release(trig);
        return;
      }
      const id = idForMidi(s.midiControl.map, m, s.midiControl.channel);
      const def = id ? MIDI_ACTIONS.find((a) => a.id === id) : undefined;
      if (!id || !def) return;
      // Tap, quick double press and hold are worked out in src/pedal.ts. A button with a hold waits to see which
      // it is (a tap runs when you let go); a button without one runs at once.
      pedalRef.current.press(trig, {
        tapId: id,
        doubleId: parseDoubleMap(s.midiControl.double)[id],
        holdId: parseHoldMap(s.midiControl.hold)[id],
        doubleMs: s.midiControl.doubleMs,
        holdMs: s.midiControl.holdMs,
        tapIsToggle: isToggleAction(def.action),
        assumeReleases: s.midiControl.releases,
      });
    });
  }, []);

  // ---- Parts tab helpers
  const PARTS = ['bass', 'pad', 'keys', 'weave', 'dancer', 'drums', 'loops'] as const;
  const [partIdx, setPartIdx] = useState(0);
  // Which drum's settings the Drums module shows (one at a time).
  const [drumIdx, setDrumIdx] = useState(0);
  const [editStep, setEditStep] = useState(0);
  const [myRhythmName, setMyRhythmName] = useState('');

  // ---- Loop player
  const loopLib = parseLibrary(state.loopLib);
  // Lanes (a starter journey's) that name a loop by file name find it when it is in the library under another folder name.
  useEffect(() => {
    setState((s) => resolveLaneIds(s));
  }, [state.loopLib]);
  const loopFolders = folderNames(loopLib);
  const instruments = instrumentList(loopLib);
  const [laneBrowse, setLaneBrowse] = useState<number[]>([0, 0, 0, 0, 0]);
  const [importNote, setImportNote] = useState('');
  // Make the "Add loops" folder exist so it shows in the Files app under MidiBed.
  useEffect(() => {
    try {
      if (fsApi) new fsApi.Directory(fsApi.Paths.document, 'Add loops').create({ intermediates: true, idempotent: true });
    } catch {
      // not available (tests, web)
    }
  }, []);
  // What the lane browser shows: how close to the tempo, and words the loop's name must contain.
  const [loopNear, setLoopNear] = useState(0);
  const [loopText, setLoopText] = useState('');
  const [loopInstrument, setLoopInstrument] = useState('');
  // Hearing a loop on its own (Loop player > Hear a loop), without putting it in a lane.
  const [hearIdx, setHearIdx] = useState(0);
  // The Kind filter (index into KIND_NAMES) and the pool being worked on (0 = none, else the pool's position + 1).
  const [loopKind, setLoopKind] = useState(0);
  const [poolSel, setPoolSel] = useState(0);
  const [poolHear, setPoolHear] = useState(1);
  const pools = parsePools(state.pools);
  const updatePools = (fn: (p: Pool[]) => Pool[]) => setState((s) => ({ ...s, pools: stringifyPools(fn(parsePools(s.pools))) }));
  // The Kind filter as a loop kind: 'Suited to the lane' gives rhythm loops to lanes 1-4 and beds to the ambience lane,
  // and shows everything where there is no lane (hearing, pools).
  const kindFor = (lane: number | null): string => {
    if (loopKind === 1) return 'rhythm';
    if (loopKind === 2) return 'bed';
    if (loopKind === 3) return 'hit';
    if (loopKind === 4 || lane === null) return '';
    return lane === AMBIENCE_LANE ? 'bed' : 'rhythm';
  };
  const [hearing, setHearing] = useState<string | null>(null);
  const hearLoop = (l: LibraryLoop) => {
    const level = (Math.max(0, Math.min(150, state.loopMaster)) / 100) * matchGain(l.peak, l.rms);
    engine.previewLoop(loopPath(l.file), l.seconds, level);
    setHearing(l.id);
  };
  const stopHearing = () => {
    engine.stopPreview();
    setHearing(null);
  };
  // Leaving the Loop player tab ends the audition.
  useEffect(() => {
    if (tab !== 'player' && hearing) {
      engine.stopPreview();
      setHearing(null);
    }
  }, [tab, hearing]);
  const patchLane = (i: number, change: Partial<BedState['lanes'][number]>) =>
    setState((s) => ({ ...s, lanes: s.lanes.map((l, k) => (k === i ? { ...l, ...change } : l)) }));
  // Sound packs (Setup > Sound packs): folders of recorded sounds, each subfolder a group.
  const [packNote, setPackNote] = useState('');
  const [packView, setPackView] = useState(0);
  const packSafe = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_');
  const importPackFolder = async () => {
    if (!fsApi) {
      setPackNote('Adding packs works in the app on the phone');
      return;
    }
    try {
      const picked = await fsApi.Directory.pickDirectoryAsync();
      const packName = packSafe(picked.name);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const found: { file: any; folder: string }[] = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const walk = (d: any, folderName: string, depth: number) => {
        if (depth > 4) return;
        for (const item of d.list()) {
          if (item instanceof fsApi.Directory) walk(item, depth === 0 ? item.name : folderName, depth + 1);
          else if (isAudioFile(item.name)) found.push({ file: item, folder: folderName });
        }
      };
      walk(picked, 'All', 0);
      if (found.length === 0) {
        setPackNote('No audio files found in that folder');
        announceLater('No audio files found', 100);
        return;
      }
      announceLater(`Adding ${found.length} sounds`, 100);
      const dest = new fsApi.Directory(fsApi.Paths.document, 'packs', packName);
      dest.create({ intermediates: true, idempotent: true });
      const added: PackSound[] = [];
      for (const { file, folder } of found) {
        const groupDir = new fsApi.Directory(dest, packSafe(folder));
        groupDir.create({ intermediates: true, idempotent: true });
        const target = new fsApi.File(groupDir, file.name);
        if (!target.exists) await file.copy(target);
        added.push({ pack: packName, group: cleanGroupName(folder), folder, file: `${packName}/${packSafe(folder)}/${file.name}`, level: levelOf(file.name) });
      }
      setState((s) => ({ ...s, packLib: JSON.stringify([...withoutPack(parsePacks(s.packLib), packName), ...added]) }));
      const groupCount = new Set(added.map((a) => a.group)).size;
      setPackNote(`Added the pack ${packName}: ${added.length} sounds in ${groupCount} ${groupCount === 1 ? 'group' : 'groups'}.`);
      announceLater(`Added ${packName}`, 300);
    } catch {
      setPackNote('Could not add that folder');
      announceLater('Could not add that folder', 100);
    }
  };
  const removePack = (pack: string) => {
    Alert.alert('Remove the pack', `Remove ${pack} and delete the copies MidiBed made? Your original files are not touched.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          try {
            if (fsApi) {
              const dir = new fsApi.Directory(fsApi.Paths.document, 'packs', pack);
              if (dir.exists) dir.delete();
            }
          } catch {
            // the entries go either way
          }
          setState((s) => ({
            ...s,
            packLib: JSON.stringify(withoutPack(parsePacks(s.packLib), pack)),
            drums: s.drums.map((d) => (d.packId === pack ? { ...d, packId: '', packGroup: '' } : d)),
          }));
          setPackView(0);
          setPackNote(`Removed ${pack}`);
          announceLater(`Removed ${pack}`, 200);
        },
      },
    ]);
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const importLoops = async (source: any | null) => {
    if (!fsApi) {
      setImportNote('Adding loops works in the app on the phone');
      return;
    }
    try {
      const picked = source ?? (await fsApi.Directory.pickDirectoryAsync());
      const dest = new fsApi.Directory(fsApi.Paths.document, 'loops');
      dest.create({ intermediates: true, idempotent: true });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const found: { file: any; folder: string; name: string; loose?: boolean }[] = [];
      // MidiBed's own storage folders are never read as a source: picking the app's main folder must not
      // copy the loops it already holds (loops), the sound packs, backups or recordings back into itself.
      const norm = (uri: string) => String(uri).replace(/\/+$/, '');
      const docDir = new fsApi.Directory(fsApi.Paths.document);
      const ownDirs = ['loops', 'packs', 'backup', 'recordings'].map((n) => norm(new fsApi.Directory(fsApi.Paths.document, n).uri));
      const pickedIsRoot = norm(picked.uri) === norm(docDir.uri);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const walk = (d: any, folderName: string, depth: number) => {
        if (depth > 6) return;
        for (const item of d.list()) {
          if (item instanceof fsApi.Directory) {
            if (ownDirs.includes(norm(item.uri))) continue;
            walk(item, item.name, depth + 1);
          } else if (isAudioFile(item.name) && !(pickedIsRoot && depth === 0)) found.push({ file: item, folder: folderName, name: item.name });
        }
      };
      walk(picked, picked.name, 0);
      if (source || pickedIsRoot) {
        // Audio files copied straight into MidiBed's folder (iTunes File Sharing cannot add folders): a name like
        // "Folder name__loop.flac" is filed under "Folder name"; others go under "Loose files".
        for (const item of new fsApi.Directory(fsApi.Paths.document).list()) {
          if (item instanceof fsApi.Directory || !isAudioFile(item.name)) continue;
          const cut = item.name.indexOf('__');
          found.push({
            file: item,
            folder: cut > 0 ? item.name.slice(0, cut) : 'Loose files',
            name: cut > 0 ? item.name.slice(cut + 2) : item.name,
            loose: true,
          });
        }
      }
      if (found.length === 0) {
        setImportNote('No audio files found in that folder');
        announceLater('No audio files found', 100);
        return;
      }
      type Item = (typeof found)[number];
      // Copying happens only after the player has been told what was found and has said yes (see below).
      const runImport = async (items: Item[]) => {
        try {
      announceLater(`Adding ${items.length} files`, 100);
      const added: LibraryLoop[] = [];
      // What the library already holds, by audio fingerprint: a loop that is the same audio as one already here
      // (found again under another folder or name) is not stored twice.
      const have = new Map<string, LibraryLoop>();
      for (const l of parseLibrary(latest.current.loopLib)) {
        const fp = fingerprintOf(l.seconds, l.peak, l.rms);
        if (fp) have.set(fp, l);
      }
      const replaced: Record<string, string> = {};
      let skipped = 0;
      for (let n = 0; n < items.length; n++) {
        const { file, folder, name, loose } = items[n];
        const stored = `${folder}__${name}`.replace(/[\\/:*?"<>|]/g, '_');
        const target = new fsApi.File(dest, stored);
        const existed = target.exists;
        if (!existed) await file.copy(target);
        const info = await engine.probeLoop(loopPath(stored));
        if (!info) continue;
        const id = `${folder}/${name}`;
        const fp = fingerprintOf(info.seconds, info.peak, info.rms);
        const twin = fp ? have.get(fp) : undefined;
        if (twin && twin.id !== id) {
          if (stored.length < twin.file.length) {
            // The copy already in the library has a longer, clumsier name (it was found from the wrong folder level):
            // this one replaces it, and lanes and pools that used the old one now use this one.
            if (twin.file !== stored) {
              try {
                new fsApi.File(dest, twin.file).delete();
              } catch {
                /* the entry is replaced either way */
              }
            }
            replaced[twin.id] = id;
          } else {
            // Already in the library under a better name: drop the copy just made and skip this one.
            if (!existed) {
              try {
                target.delete();
              } catch {
                /* harmless */
              }
            }
            if (loose) {
              try {
                file.delete();
              } catch {
                /* leave it where it is */
              }
            }
            skipped++;
            continue;
          }
        }
        // A loose file (put there by iTunes) is now safely copied: remove it so it is not stored twice.
        if (loose) {
          try {
            file.delete();
          } catch {
            /* leave it where it is */
          }
        }
        const bpm = tempoFromName(name) ?? tempoFromName(folder);
        const fit = barsFromLength(info.seconds, bpm);
        const entry: LibraryLoop = {
          peak: info.peak,
          rms: info.rms,
          id,
          name: name.replace(/\.[A-Za-z0-9]+$/, ''),
          folder,
          file: stored,
          seconds: info.seconds,
          bpm,
          bars: fit.bars,
          repeats: fit.repeats,
          nudge: nudgeFromOnsets(info.onsets, bpm),
        };
        added.push(entry);
        if (fp) have.set(fp, entry);
        if (n % 10 === 9) setImportNote(`Added ${n + 1} of ${items.length}`);
      }
      setState((s) => dropLoops({ ...s, loopLib: addToLibrary(s.loopLib, added) }, replaced));
      const said = `Added ${added.length} loops${skipped > 0 ? `, skipped ${skipped} already in the library` : ''}`;
      setImportNote(said);
      announceLater(said, 100);
        } catch (e) {
          const why = e instanceof Error && e.message ? e.message.slice(0, 160) : 'no reason given';
          setImportNote(`Adding loops failed. The reason: ${why}`);
          announceLater('Adding loops failed', 100);
        }
      };
      // Look before copying: say what was found and ask, so a folder picked by mistake is caught with nothing copied.
      const storedName = (f: Item) => `${f.folder}__${f.name}`.replace(/[\\/:*?"<>|]/g, '_');
      const libFiles = new Set(parseLibrary(latest.current.loopLib).map((l) => l.file));
      const fresh = found.filter((f) => !libFiles.has(storedName(f)));
      const looseDone = found.filter((f) => libFiles.has(storedName(f)) && f.loose);
      const alreadyCount = found.length - fresh.length;
      if (fresh.length === 0 && looseDone.length === 0) {
        const nothing = `Found ${found.length} audio ${found.length === 1 ? 'file' : 'files'}, and all of them are already in the library. Nothing was added.`;
        setImportNote(nothing);
        announceLater(nothing, 100);
        return;
      }
      const folderCount = new Set(fresh.map((f) => f.folder)).size;
      const summary =
        `Found ${found.length} audio ${found.length === 1 ? 'file' : 'files'}. ${alreadyCount} already in the library. ${fresh.length} new` +
        (fresh.length > 0 ? `, in ${folderCount} ${folderCount === 1 ? 'folder' : 'folders'}` : '') +
        '.' +
        (looseDone.length > 0 ? ` ${looseDone.length} loose ${looseDone.length === 1 ? 'copy' : 'copies'} of loops already stored will be removed from the MidiBed folder.` : '');
      setImportNote(summary);
      announceLater(summary, 100);
      Alert.alert('Add loops', summary, [
        { text: 'Cancel', style: 'cancel', onPress: () => setImportNote('Nothing was added') },
        { text: fresh.length > 0 ? `Add ${fresh.length}` : 'Remove the loose copies', onPress: () => void runImport([...fresh, ...looseDone]) },
      ]);
    } catch (e) {
      const why = e instanceof Error && e.message ? e.message.slice(0, 160) : 'no reason given';
      setImportNote(`Adding loops was cancelled or failed. The reason: ${why}`);
      announceLater('Adding loops was cancelled or failed', 100);
    }
  };
  const importLoopFolder = () => void importLoops(null);
  // The folder "Add loops" in MidiBed's own folder (Files > On My iPhone > MidiBed): no picker needed.
  const scanAddLoopsFolder = () => {
    if (!fsApi) {
      setImportNote('Adding loops works in the app on the phone');
      return;
    }
    try {
      const inbox = new fsApi.Directory(fsApi.Paths.document, 'Add loops');
      inbox.create({ intermediates: true, idempotent: true });
      void importLoops(inbox);
    } catch (e) {
      setImportNote('The Add loops folder could not be opened');
    }
  };
  // Loops added before loudness matching or timing correction have no measurement: read them again from their copies.
  const needsMeasuring = (l: LibraryLoop) => !(l.peak && l.rms) || l.nudge === undefined;
  const measureLibrary = async () => {
    const todo = parseLibrary(latest.current.loopLib).filter(needsMeasuring);
    if (todo.length === 0) {
      setImportNote('Every loop in the library is already measured');
      return;
    }
    announceLater(`Measuring ${todo.length} loops`, 100);
    const done: LibraryLoop[] = [];
    for (let n = 0; n < todo.length; n++) {
      const info = await engine.probeLoop(loopPath(todo[n].file));
      if (info) done.push({ ...todo[n], peak: info.peak, rms: info.rms, nudge: nudgeFromOnsets(info.onsets, todo[n].bpm) ?? todo[n].nudge });
      if (n % 10 === 9) setImportNote(`Measured ${n + 1} of ${todo.length}`);
    }
    setState((s) => ({ ...s, loopLib: addToLibrary(s.loopLib, done) }));
    setImportNote(`Measured ${done.length} loops`);
    announceLater(`Measured ${done.length} loops`, 100);
  };
  const unmeasuredLoops = loopLib.filter(needsMeasuring).length;
  // A loop placed on a lane (or in a pool a lane uses) that has no timing measurement yet is measured at once.
  const timingTried = useRef(new Set<string>());
  useEffect(() => {
    if (!ready || !hasNativeEngine) return;
    const wanted = new Set<string>();
    for (const l of state.lanes) {
      if (l.loop) wanted.add(l.loop);
      const p = l.pool ? pools.find((x) => x.id === l.pool) : undefined;
      if (p) p.loops.forEach((id) => wanted.add(id));
    }
    const todo = loopLib.filter((l) => wanted.has(l.id) && l.nudge === undefined && !timingTried.current.has(l.id));
    if (todo.length === 0) return;
    todo.forEach((l) => timingTried.current.add(l.id));
    void (async () => {
      const done: LibraryLoop[] = [];
      for (const l of todo) {
        const info = await engine.probeLoop(loopPath(l.file));
        const nudge = info ? nudgeFromOnsets(info.onsets, l.bpm) : undefined;
        if (nudge !== undefined) done.push({ ...l, nudge });
      }
      if (done.length > 0) setState((s) => ({ ...s, loopLib: addToLibrary(s.loopLib, done) }));
    })();
  }, [state.lanes, state.pools, state.loopLib, ready]);
  // Loops that are copies of another loop (same audio under another folder or name): found by their measurements.
  const dupePlan = planDuplicates(loopLib);
  const removeDuplicateLoops = () => {
    const plan = planDuplicates(parseLibrary(latest.current.loopLib));
    if (plan.remove.length === 0) {
      setImportNote('There are no duplicate loops');
      return;
    }
    Alert.alert(
      'Remove duplicate loops',
      `${plan.remove.length} loops are copies of other loops in the library. Delete the extra copies MidiBed made? The loop you keep is the one with the cleaner name, and any lane or pool that used a copy will use it instead. Your original files are not touched.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            try {
              if (fsApi) {
                const dir = new fsApi.Directory(fsApi.Paths.document, 'loops');
                const keepFiles = new Set(parseLibrary(latest.current.loopLib).filter((l) => !(l.id in plan.remap)).map((l) => l.file));
                for (const l of plan.remove) {
                  if (keepFiles.has(l.file)) continue;
                  try {
                    new fsApi.File(dir, l.file).delete();
                  } catch {
                    /* the entry goes either way */
                  }
                }
              }
            } catch {
              /* the entries go either way */
            }
            setState((s) => dropLoops(s, plan.remap));
            setImportNote(`Removed ${plan.remove.length} duplicate loops`);
            announceLater(`Removed ${plan.remove.length} duplicate loops`, 100);
          },
        },
      ],
    );
  };
  const clearLoopLibrary = () => {
    Alert.alert('Clear the loop library', 'Remove every loop from the library and delete the copies MidiBed made? Your original files are not touched.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          try {
            if (fsApi) {
              const dir = new fsApi.Directory(fsApi.Paths.document, 'loops');
              if (dir.exists) dir.delete();
            }
          } catch {
            // the library is cleared either way
          }
          setState((s) => ({ ...s, loopLib: '[]', lanes: s.lanes.map((l) => ({ ...l, loop: '', on: false })) }));
          setImportNote('The library is empty');
        },
      },
    ]);
  };
  useEffect(() => afterRedraw());
  const sectionUi = parseSectionUi(state.sectionUi);
  const sectionUiValue = {
    ui: sectionUi,
    toggle: (id: string) => setState((s) => ({ ...s, sectionUi: JSON.stringify(toggleSection(parseSectionUi(s.sectionUi), id)) })),
  };
  const part = PARTS[partIdx];
  const partName = LAYER_NAMES[part];
  const partRole: ProfileRole | null = part === 'bass' ? 'drone' : part === 'pad' ? 'pad' : part === 'drums' ? 'drums' : part === 'loops' ? 'loops' : part === 'keys' ? 'keys' : part === 'dancer' ? 'dancer' : null;
  const partProfile = partRole ? getProfile(state.profiles[partRole]) : getProfile('none');
  const soundSlot: number | undefined = part === 'bass' ? 0 : part === 'drums' ? 1 : part === 'pad' ? 2 : part === 'keys' ? 3 : part === 'dancer' ? 4 : undefined;
  const partChannelsOf = (p: (typeof PARTS)[number]): number[] =>
    p === 'bass' ? [state.drone.channel] : p === 'pad' ? [state.pad.channel] : p === 'keys' ? [state.keys.channel] : p === 'weave' ? [state.weave.channel] : p === 'dancer' ? [state.dancer.channel] : p === 'drums' ? state.drums.map((d) => d.channel) : [state.loops.channel];
  const onThisPart = (channel: number) => partChannelsOf(part).includes(channel);
  const anyPartChannel = (channel: number) => PARTS.some((p) => partChannelsOf(p).includes(channel));
  const partIsOn =
    part === 'bass' ? state.drone.enabled : part === 'pad' ? state.pad.enabled : part === 'keys' ? state.keys.enabled : part === 'weave' ? state.weave.enabled : part === 'dancer' ? state.dancer.enabled : part === 'drums' ? state.percussion : state.loops.enabled;
  const setPartOn = (p: (typeof PARTS)[number], on: boolean) => {
    if (p === 'bass') patchDrone({ enabled: on });
    else if (p === 'pad') patchPad({ enabled: on });
    else if (p === 'keys') patchKeys({ enabled: on });
    else if (p === 'weave') patchWeave({ enabled: on });
    else if (p === 'dancer') patchDancer({ enabled: on });
    else if (p === 'drums') patch({ percussion: on });
    else patchLoops({ enabled: on });
  };
  // Switching a part's output off or on: a short pause for the new setting to reach the engine, then all notes off, so
  // nothing hangs on one side and the bass and pad start again on the other.
  const setPartOutput = (p: Exclude<(typeof PARTS)[number], 'weave'>, change: Partial<{ midi: boolean; synth: boolean }>) => {
    setState((s) => ({ ...s, outputs: { ...s.outputs, [p]: { ...s.outputs[p], ...change } } }));
    setTimeout(() => engine.panic(), 200);
  };
  const setSolo = (layer: Layer | null) => {
    setState((s) => ({ ...s, solo: layer }));
    announceLater(layer ? `Solo ${LAYER_NAMES[layer]}` : 'Solo cleared', 150);
  };
  const [lastKeyText, setLastKeyText] = useState('none yet');
  const soloArmedAt = useRef(0);

  const renderWanderer = (w: WandererState, i: number) => (
              <View key={w.name} style={styles.group}>
                <Toggle label={`${w.name} wander`} value={w.enabled} onChange={(v) => patchWanderer(i, { enabled: v })} />
                {(() => {
                  const prof = profileForChannel(state, w.channel);
                  const idx = prof.ccs.findIndex((c) => c.cc === w.cc);
                  return prof.ccs.length > 0 ? (
                    <Stepper
                      label={`${w.name} target control`}
                      value={idx}
                      onChange={(v) => patchWanderer(i, { cc: prof.ccs[Math.max(0, v)].cc })}
                      min={-1}
                      max={prof.ccs.length - 1}
                      format={(v) => (v < 0 ? `custom, CC ${w.cc}` : `${prof.ccs[v].name}, CC ${prof.ccs[v].cc}`)}
                      hint={`Controls known for ${prof.name}. Swipe to choose what this wanderer moves.`}
                    />
                  ) : null;
                })()}
                <Stepper
                  label={`${w.name} CC number`}
                  value={w.cc}
                  onChange={(v) => patchWanderer(i, { cc: v })}
                  min={0}
                  max={127}
                  bigStep={10}
                  format={(v) => {
                    const name = ccName(profileForChannel(state, w.channel), v);
                    return name ? `${v}, ${name}` : String(v);
                  }}
                />
                <Stepper label={`${w.name} MIDI channel`} value={w.channel} onChange={(v) => patchWanderer(i, { channel: v })} min={0} max={15} format={channelText} />
                <ActionButton
                  flick
                  label={`Send ${w.name} test sweep`}
                  hint="Sweeps this control change from zero to full and back over three seconds, for MIDI learn"
                  onPress={() => testSweep(w.channel, w.cc)}
                />
                <Stepper label={`${w.name} lowest`} value={w.min} onChange={(v) => patchWanderer(i, { min: Math.min(v, w.max) })} min={0} max={127} bigStep={10} />
                <Stepper label={`${w.name} highest`} value={w.max} onChange={(v) => patchWanderer(i, { max: Math.max(v, w.min) })} min={0} max={127} bigStep={10} />
                <Stepper
                  label={`${w.name} cycle`}
                  value={w.cycleBars}
                  onChange={(v) => patchWanderer(i, { cycleBars: v })}
                  min={1}
                  max={64}
                  bigStep={4}
                  format={(v) => (v === 1 ? '1 bar' : `${v} bars`)}
                  hint="How many bars one full sweep takes. Different lengths on different filters drift against each other and line up now and then."
                />
                <ActionButton
                  label={`Match ${w.name} to the chord loop`}
                  hint="Sets the cycle to exactly one run through the chords"
                  onPress={() => patchWanderer(i, { cycleBars: Math.max(1, Math.min(64, state.harmony.barsPerChord * state.harmony.count)) })}
                />
                <Stepper
                  label={`${w.name} looseness`}
                  value={w.looseness}
                  onChange={(v) => patchWanderer(i, { looseness: v })}
                  min={0}
                  max={100}
                  step={10}
                  format={(v) => (v === 0 ? '0 percent, a clean regular cycle' : v === 100 ? '100 percent, free wandering' : `${v} percent`)}
                  hint="Zero is a regular rise and fall. One hundred wanders freely. In between is a regular breath with a random wobble."
                />
                <Stepper
                  label={`${w.name} starts`}
                  value={w.phase}
                  onChange={(v) => patchWanderer(i, { phase: v })}
                  min={0}
                  max={3}
                  format={(v) => PHASE_NAMES[v]}
                  hint="Where in its cycle it starts at the beginning of a scene. Stagger two filters so they do not move together."
                />
                <Stepper
                  label={`${w.name} smoothing`}
                  value={w.smoothBeats}
                  onChange={(v) => patchWanderer(i, { smoothBeats: v })}
                  min={1}
                  max={16}
                  format={(v) => (v === 1 ? '1 beat' : `${v} beats`)}
                />
                <Stepper
                  label={`${w.name} moves against`}
                  value={w.opposes}
                  onChange={(v) => {
                    // skip over itself, and stay inside the list
                    let next = v === i ? (v > w.opposes ? v + 1 : v - 1) : v;
                    next = Math.max(-1, Math.min(state.wanderers.length - 1, next));
                    patchWanderer(i, { opposes: next === i ? -1 : next });
                  }}
                  min={-1}
                  max={state.wanderers.length - 1}
                  format={(v) => (v < 0 ? 'nothing' : state.wanderers[v]?.name ?? 'nothing')}
                  hint="Moves the opposite way to another filter, so the whole mix does not get brighter and darker at the same time."
                />
                {w.opposes >= 0 && (
                  <Stepper label={`${w.name} opposition`} value={w.opposeAmount} onChange={(v) => patchWanderer(i, { opposeAmount: v })} min={10} max={100} step={10} format={(v) => `${v} percent`} />
                )}
              </View>
  );

  // Copy the favorites of another part into this one (each part keeps its own list).
  const renderCopyFavs = (sl: SoundSlot, i: number) => {
    const others = state.sounds.map((_, k) => k).filter((k) => k !== i);
    const pos = Math.max(0, Math.min(others.length - 1, copyFrom[i] ?? 0));
    const keyOf = (k: number) => favKey(slotProfileId(state, state.sounds[k].name), state.sounds[k].name);
    const src = state.sounds[others[pos]];
    const srcCount = favsFor(state.soundFavs, keyOf(others[pos])).length;
    const myKey = favKey(slotProfileId(state, sl.name), sl.name);
    return (
      <>
        <Stepper
          label={`${sl.name}: copy favorites from`}
          value={pos}
          onChange={(v) => setCopyFrom((c) => ({ ...c, [i]: v }))}
          min={0}
          max={others.length - 1}
          format={(v) => `${state.sounds[others[v]].name}, ${favsFor(state.soundFavs, keyOf(others[v])).length} favorites`}
          hint="Each part keeps its own list of favorites. Pick another part to start this list from its favorites"
        />
        {srcCount > 0 && (
          <ActionButton
            label={`Copy ${srcCount} favorites from ${src.name} into ${sl.name}`}
            hint="Adds them to this part's list. Ones it already has are skipped"
            onPress={() => {
              setState((s) => ({ ...s, soundFavs: copyFavs(s.soundFavs, keyOf(others[pos]), myKey) }));
              announceLater(`Copied favorites from ${src.name}`, 300);
            }}
          />
        )}
      </>
    );
  };

  // A short listening test that finds out how an app picks its sounds (program only, bank MSB, or MSB and LSB).
  const runProbeTest = (sl: SoundSlot, i: number, test: number) => {
    probeTimers.current.forEach((t) => clearTimeout(t));
    probeTimers.current = [];
    const ch = slotChannel(latest.current, sl.name);
    const t = PROBE_TESTS[test];
    const play = (m: ProbeMessage, at: number) => {
      probeTimers.current.push(setTimeout(() => engine.sendProgramChange(ch, m.program, m.msb, m.lsb), at));
      probeTimers.current.push(setTimeout(() => engine.sendNote(ch, 60, 90, 1000), at + 500));
    };
    play(t.a, 0);
    play(t.b, 2200);
    probeTimers.current.push(setTimeout(() => setProbe((p) => (p && p.slot === i ? { ...p, asked: true } : p)), 3800));
    setProbe({ slot: i, test, asked: false, summary: '' });
    announceLater('Listen for the sound to change', 200);
  };
  const answerProbe = (sl: SoundSlot, i: number, changed: boolean) => {
    if (!probe) return;
    const r = probeNext(probe.test, changed);
    if (r.done) {
      const appId = slotProfileId(state, sl.name);
      setState((s) => ({ ...s, soundModes: setSoundMode(s.soundModes, appId, r.mode) }));
      setProbe({ slot: i, test: probe.test, asked: false, summary: r.summary });
      announceLater(r.summary, 300);
    } else {
      setProbe({ slot: i, test: r.next, asked: false, summary: '' });
    }
  };
  const renderProbe = (sl: SoundSlot, i: number) => {
    const appName = getProfile(slotProfileId(state, sl.name)).name;
    const mine = probe !== null && probe.slot === i;
    return (
      <Section inner title={`${sl.name}: find out how ${appName} picks sounds`}>
        <Note>
          Not sure whether this app uses banks? This check sends two sound choices a couple of seconds apart with a note after each, and you say whether the sound changed. It then sets how MidiBed counts this app's sounds. Make sure the app is listening on this part's channel first. A plug-in inside a host such as AUM may only take sound changes through the host.
        </Note>
        {mine && probe && probe.summary !== '' && (
          <View accessible accessibilityLabel="Sound check result" accessibilityValue={{ text: probe.summary }}>
            <Text style={styles.note}>{probe.summary}</Text>
          </View>
        )}
        {mine && probe && probe.summary === '' && (
          <>
            <View accessible accessibilityLabel="Sound check step" accessibilityValue={{ text: PROBE_TESTS[probe.test].about }}>
              <Text style={styles.note}>{PROBE_TESTS[probe.test].about}</Text>
            </View>
            <ActionButton
              flick
              label={`Play test ${probe.test + 1}`}
              hint="Sends the two sound choices a couple of seconds apart, with a note after each. Listen for whether the sound changes"
              onPress={() => runProbeTest(sl, i, probe.test)}
            />
            {probe.asked && (
              <>
                <ActionButton label="The sound changed" onPress={() => answerProbe(sl, i, true)} />
                <ActionButton label="The sound did not change" onPress={() => answerProbe(sl, i, false)} />
              </>
            )}
          </>
        )}
        {(!mine || (probe && probe.summary !== '')) && (
          <ActionButton
            label={mine ? 'Start the sound check again' : 'Start the sound check'}
            onPress={() => setProbe({ slot: i, test: 0, asked: false, summary: '' })}
          />
        )}
      </Section>
    );
  };

  const renderSlot = (sl: SoundSlot, i: number) => (
              <View key={sl.name} style={styles.group}>
                {(() => {
                  const profile = getProfile(slotProfileId(state, sl.name));
                  const mode = soundModeFor(state.soundModes, profile);
                  return (
                    <>
                      <Stepper
                        label={`${sl.name} sound number`}
                        value={toSoundNumber(mode, sl)}
                        onChange={(v) => patchSound(i, fromSoundNumber(mode, v))}
                        min={0}
                        max={soundNumberMax(mode)}
                        bigStep={mode === 0 ? 10 : 128}
                        format={(v) => describeSoundNumber(mode, v)}
                        hint={mode === 0 ? 'Swipe up or down to change sound. Sends immediately.' : 'Swipe up or down to change sound; past the last program it goes on to the next bank. The custom actions jump a whole bank. Sends immediately.'}
                      />
                      <Stepper
                        label={`${sl.name} sound numbering`}
                        value={mode}
                        onChange={(v) => setState((s) => ({ ...s, soundModes: setSoundMode(s.soundModes, profile.id, v as SoundMode) }))}
                        min={0}
                        max={2}
                        format={(v) => `${profile.name} counts ${SOUND_MODE_NAMES[v].toLowerCase()}`}
                        hint="How this app chooses sounds. If you are not sure, use the sound check at the end of this section"
                      />
                    </>
                  );
                })()}
                <Stepper
                  label={`${sl.name} program`}
                  value={sl.program}
                  onChange={(v) => patchSound(i, { program: v })}
                  min={0}
                  max={127}
                  bigStep={10}
                  hint="Swipe up or down to change sound. Sends immediately. Numbers match what the other app shows when it counts from zero."
                />
                {(() => {
                  const appId = slotProfileId(state, sl.name);
                  const appName = getProfile(appId).name;
                  const usesLSB = getProfile(appId).bankUsesLSB !== false;
                  const fKey = favKey(appId, sl.name);
                  const favs = favsFor(state.soundFavs, fKey);
                  const current: Favorite = { name: '', program: sl.program, sendBank: sl.sendBank, bankMSB: sl.bankMSB, bankLSB: usesLSB ? sl.bankLSB : 0 };
                  const idx = favs.findIndex((f) => sameFavorite(f, current));
                  return (
                    <>
                      {favs.length > 0 && (
                        <Stepper
                          label={`${sl.name} favorite`}
                          value={idx}
                          onChange={(v) => {
                            const f = favs[Math.max(0, Math.min(favs.length - 1, v))];
                            if (!f) return;
                            const next = applyFavorite(state, i, f);
                            setState(next);
                            sendSound(next.sounds[i]);
                          }}
                          min={-1}
                          max={favs.length - 1}
                          format={(v) => (v < 0 ? 'current sound is not a favorite' : `${favLabel(favs[v], usesLSB)}, ${v + 1} of ${favs.length}`)}
                          hint={`Swipe up or down to step through your ${appName} favorites, with their banks. Sends immediately.`}
                        />
                      )}
                      {idx < 0 ? (
                        <>
                          <View style={styles.nameBox}>
                            <Text style={styles.note} accessibilityElementsHidden importantForAccessibility="no">Favorite name (optional)</Text>
                            <TextInput
                              style={styles.nameInput}
                              value={favNames[i] ?? ''}
                              onChangeText={(v) => setFavNames((n) => ({ ...n, [i]: v }))}
                              accessibilityLabel={`${sl.name} favorite name, optional`}
                              accessibilityHint={state.readHints ? "Optional. Type a name, then use the add button" : undefined}
                              maxLength={40}
                              autoCorrect={false}
                              placeholderTextColor={colors.dim}
                              onBlur={() => {
                  engine.reclaimKeys();
                  refreshSoon();
                }}
                            />
                          </View>
                          <ActionButton
                            label={`Add this sound to ${appName} favorites`}
                            hint={`Saves ${favLabel(current, usesLSB)}, with its bank, under ${appName}`}
                            onPress={() => {
                              setState((s) => ({ ...s, soundFavs: addFav(s.soundFavs, fKey, { ...current, name: (favNames[i] ?? '').trim() }) }));
                              setFavNames((n) => ({ ...n, [i]: '' }));
                              announceLater(`Saved to ${appName} favorites`, 300);
                            }}
                          />
                        </>
                      ) : (
                        <ActionButton
                          label={`Remove this sound from ${appName} favorites`}
                          onPress={() => {
                            setState((s) => ({ ...s, soundFavs: removeFav(s.soundFavs, fKey, current) }));
                            announceLater(`Removed from ${appName} favorites`, 300);
                          }}
                        />
                      )}
                    </>
                  );
                })()}
                {renderCopyFavs(sl, i)}
                <Toggle label={`${sl.name} send bank select`} value={sl.sendBank} onChange={(v) => patchSound(i, { sendBank: v })} />
                {sl.sendBank && (
                  <>
                    <Stepper label={`${sl.name} bank MSB`} value={sl.bankMSB} onChange={(v) => patchSound(i, { bankMSB: v })} min={0} max={127} />
                    {getProfile(slotProfileId(state, sl.name)).bankUsesLSB !== false && (
                      <Stepper label={`${sl.name} bank LSB`} value={sl.bankLSB} onChange={(v) => patchSound(i, { bankLSB: v })} min={0} max={127} />
                    )}
                  </>
                )}
                <ActionButton flick label={`Send ${sl.name} sound now`} onPress={() => sendSound(sl)} />
                {renderProbe(sl, i)}
              </View>
  );

  const mandalaView = (
    <Mandala
      patterns={drumRings(state)}
      playing={playing}
      bpm={state.bpm}
      size={mandala}
      bass={partLook(state.solo ? state.solo === 'bass' : state.drone.enabled, playing && motionNow.bass, state.motion.bass.kind)}
      pad={partLook(state.solo ? state.solo === 'pad' : state.pad.enabled, playing && motionNow.pad, state.motion.pad.kind)}
      chords={state.harmony.count}
      barsPerChord={state.harmony.barsPerChord}
      held={state.chordHold}
      mode={state.harmony.mode}
      keyNote={keyRoot(state)}
    />
  );

  return (
    <HelpContext.Provider value={{ notes: state.showNotes, hints: state.readHints }}>
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <StatusBar style="light" />
        <Pager style={styles.fill} onPage={handlePage} onMagicTap={onMagicTap} onKey={onShortcutKey}>
          <View style={styles.fill}>
            <View style={[styles.fill, wide && styles.columns]}>
            {/* Always there: across the top, or down the left side of an iPad turned on its side. */}
            <ScrollView style={wide ? [styles.side, { width: side }] : styles.top} contentContainerStyle={styles.strip} alwaysBounceVertical={false}>
          <View style={styles.titleRow}>
            <Text style={styles.title} accessibilityRole="header">
              MidiBed
            </Text>
            <BeatCounter playing={playing} style={styles.position} />
          </View>
          {!hasNativeEngine && (
            <Text style={styles.warn}>Native MIDI engine not available in this build; the controls work but nothing plays.</Text>
          )}

          <Pressable
            ref={playRef}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={styles.play}
            accessibilityRole="button"
            accessibilityLabel={playing ? (endingBars !== null ? 'Stop now' : 'Stop') : 'Play'}
            onPress={() => {
              const said = togglePlay();
              if (said !== 'Stopped' && said !== 'Playing') announceLater(said, 300);
            }}
          >
            <Octagon fill={playing ? colors.stop : colors.play} edge={playing ? colors.stopLine : colors.accent} cut={18} width={2} />
            <Text style={styles.playText}>{playing ? (endingBars !== null ? 'Stop now' : 'Stop') : 'Play'}</Text>
          </Pressable>

          {/* The journey that is loaded, read as one stop. The bar and beat counter is still drawn for people who look
              (it changes every beat, so VoiceOver skips it). */}
          <View accessible accessibilityLabel="Journey" accessibilityValue={{ text: state.journeyName }} style={styles.positionBox}>
            <Text style={styles.journey}>{state.journeyName}</Text>
          </View>
          {playing && endingBars !== null && endingBars > 0 && (
            <View accessible accessibilityLabel="Ending" accessibilityValue={{ text: barsLeftText(endingBars) }}>
              <Text style={styles.note}>{barsLeftText(endingBars)}</Text>
            </View>
          )}

            <View style={styles.sceneRow}>
              {Array.from({ length: SCENE_COUNT }, (_, i) => {
                const active = i === state.activeScene;
                return (
                  <React.Fragment key={i}>
                  {i > 0 && <Diamond size={8} filled={false} color={colors.line} />}
                  <Pressable
                    hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    style={styles.sceneBtn}
                    accessibilityRole="button"
                    accessibilityLabel={sceneLabel(state, i)}
                    accessibilityState={{ selected: active }}
                    accessibilityHint={!state.readHints ? undefined : active ? 'Current scene' : 'Switches at the next bar while playing'}
                    onPress={() => goToScene(i)}
                  >
                    <Octagon fill={active ? colors.on : colors.control} edge={active ? colors.on : colors.line} cut={16} />
                    <Text style={[styles.sceneText, active && styles.sceneTextOn]}>{i + 1}</Text>
                    <Diamond size={6} filled={active} color={active ? colors.onText : colors.line} />
                  </Pressable>
                  </React.Fragment>
                );
              })}
            </View>
            <Toggle
              label="Freeze"
              value={state.frozen}
              onChange={(v) => patch({ frozen: v })}
              hint="Holds the bed as it is: the scene stops moving on by itself, and the breathing and the recurring sound pause. The chords and the filters keep going. Switch it off to carry on."
            />
            <Toggle
              label="Hold this chord"
              value={state.chordHold}
              onChange={(v) => playing && patch({ chordHold: v })}
              hint="From the next bar line the pad, the bass and the keys stay on the chord that is sounding, and the scene's countdown waits. Everything else carries on. Switch it off and the chords go on from where they were. Ends by itself when a scene starts."
            />
            <Text style={styles.note}>
              {queuedScene !== null
                ? `${sceneLabel(state, state.activeScene)} ${sceneChangeWhen(state.sceneChangeAt)}`
                : `${sceneLabel(state, state.activeScene)} is playing`}
            </Text>
            <View
              accessible
              accessibilityLabel="What happens next"
              accessibilityValue={{
                text: advanceSentence,
              }}
            >
              <Text style={styles.note}>{advanceSentence}</Text>
            </View>
            {wide ? mandalaView : null}
            </ScrollView>
            {wide ? null : <GreekKey />}
            <SectionUiContext.Provider value={sectionUiValue}>
            <ScrollView key={tab} style={styles.fill} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View ref={tabHeadingRef} accessible accessibilityRole="header" accessibilityLabel={tabAnnouncement(tab)}>
            <Text style={styles.tabHeading}>{TABS[tabIndex(tab)].label}</Text>
            <GreekKey length={144} color={colors.accent} />
          </View>
          {!wide && tab === 'live' ? mandalaView : null}
          <ActionButton label="Collapse all sections" hint="Closes every group on this screen, so you can open just the ones you want" onPress={() => patch({ sectionUi: JSON.stringify(collapseAll) })} />
          <ActionButton label="Expand all sections" onPress={() => patch({ sectionUi: JSON.stringify(expandAll) })} />
          {tab === 'live' && (
            <>
          <Section title="Journey">
            <Note>
              A journey is a set of scenes with its own key, tempo and sounds. Swipe to change journey; while playing it changes at the next bar.
            </Note>
            <Stepper
              label="Journey"
              value={state.activeJourney}
              onChange={goToJourney}
              min={0}
              max={Math.max(0, state.journeys.length - 1)}
              format={(v) => (v === state.activeJourney ? state.journeyName : state.journeys[v]?.name ?? '')}
              hint="Swipe up or down to choose a journey"
            />
            <View accessible={false} style={styles.nameBox}>
              <Text style={styles.note} accessibilityElementsHidden importantForAccessibility="no">Journey name</Text>
              <TextInput
                style={styles.nameInput}
                value={state.journeyName}
                onChangeText={(v) => setState((s) => renameJourney(s, v))}
                accessibilityLabel="Journey name"
                accessibilityHint={state.readHints ? "Double tap to edit the name of this journey" : undefined}
                maxLength={40}
                autoCorrect={false}
                placeholderTextColor={colors.dim}
                onBlur={() => {
                  engine.reclaimKeys();
                  refreshSoon();
                }}
              />
            </View>
            <View accessible accessibilityLabel="Journey length" accessibilityValue={{ text: `${journeyLengthSentence} ${journeyLengthDetail}` }}>
              <Text style={styles.note}>{journeyLengthSentence}</Text>
              <Text style={styles.note}>{journeyLengthDetail}</Text>
            </View>
            <ActionButton label="New journey" onPress={addJourney} hint="Adds a journey with the starting scenes, in the same key and tempo" />
            <Stepper
              label="Starter journey"
              value={starterIndex}
              onChange={setStarterIndex}
              min={0}
              max={STARTER_JOURNEYS.length - 1}
              format={(v) => STARTER_JOURNEYS[v].name}
              hint={`Double tap to add this one after your others and switch to it. ${STARTER_JOURNEYS[starterIndex].about}`}
              onChoose={addStarter}
            />
            <ActionButton label="Duplicate this journey" onPress={copyJourney} hint="Makes a copy of this journey with all its scenes" />
            <ActionButton label="Delete this journey" onPress={removeJourney} hint="Asks first. You always keep at least one" />
          </Section>

          <Section title="Layers" fixed>
            <ActionButton
              label="All notes off"
              hint="Ends every sounding note on every MIDI port, for a stuck note. If it is playing, the bass and pad start again straight away"
              onPress={() => {
                engine.panic();
                announceLater('All notes off', 300);
              }}
            />
            <Note>
              Quick on and off for each part, and solo to hear one part alone. Switching one fades it in or out using your fade times. On and off is saved in each scene; solo is never saved.
            </Note>
            <Toggle label="Bass drone layer" value={state.drone.enabled} onChange={(v) => patchDrone({ enabled: v })} />
            <Toggle label="Solo bass drone" value={state.solo === 'bass'} onChange={(v) => setSolo(v ? 'bass' : null)} hint="Hear only the bass drone. The others fade out and come back when you clear the solo" />
            <Toggle label="Chord pad layer" value={state.pad.enabled} onChange={(v) => patchPad({ enabled: v })} />
            <Toggle label="Solo chord pad" value={state.solo === 'pad'} onChange={(v) => setSolo(v ? 'pad' : null)} />
            <Toggle label="Keys layer" value={state.keys.enabled} onChange={(v) => patchKeys({ enabled: v })} hint="The rhythmic electric piano. Saved in each scene" />
            <Toggle label="Solo keys" value={state.solo === 'keys'} onChange={(v) => setSolo(v ? 'keys' : null)} />
            <Toggle label="MidiWeave layer" value={state.weave.enabled} onChange={(v) => patchWeave({ enabled: v })} hint="Two repeating, slowly changing melodic lines. Saved in each scene" />
            <Toggle label="Solo MidiWeave" value={state.solo === 'weave'} onChange={(v) => setSolo(v ? 'weave' : null)} />
            <Toggle label="MidiDancer layer" value={state.dancer.enabled} onChange={(v) => patchDancer({ enabled: v })} />
            <Toggle label="Solo MidiDancer" value={state.solo === 'dancer'} onChange={(v) => setSolo(v ? 'dancer' : null)} />
            <Toggle
              label="Percussion layer"
              value={state.percussion}
              onChange={(v) => patch({ percussion: v })}
              hint="Turns all the drums on or off together. Each drum keeps its own setting"
            />
            <Toggle label="Solo drums" value={state.solo === 'drums'} onChange={(v) => setSolo(v ? 'drums' : null)} />
            <Toggle
              label="Loop player layer"
              value={state.playerOn}
              onChange={(v) => patch({ playerOn: v })}
              hint="Turns all four audio loop lanes on or off together, at the next bar line. Each lane keeps its own setting. The A key does the same"
            />
            <Toggle label="Solo loop player" value={state.solo === 'player'} onChange={(v) => setSolo(v ? 'player' : null)} hint="Hear only the audio loop lanes" />
            <Toggle label="Loops app layer" value={state.loops.enabled} onChange={(v) => patchLoops({ enabled: v })} hint="The loops of another app such as DrumJam, started and stopped from MidiBed. The L key does the same" />
            <Toggle label="Solo loops app" value={state.solo === 'loops'} onChange={(v) => setSolo(v ? 'loops' : null)} />
          </Section>

          <Section title="Filters">
            <Text style={styles.note}>{filterSummary(state)}{state.filterHold ? ', held' : ''}</Text>
            <Toggle
              label="Hold the filters"
              value={state.filterHold}
              onChange={(v) => patch({ filterHold: v })}
              hint="The filters stay where they are. Switch off to let them move on from there. The W key does the same"
            />
            <Toggle
              label="Filter movement"
              value={state.filterMove}
              onChange={(v) => patch({ filterMove: v })}
              hint="Off: the filter wanderers do not move in this scene. Saved with the scene"
            />
            <Stepper
              label="Filter preset"
              value={state.filterPreset}
              onChange={(v) => patch({ filterPreset: v })}
              min={0}
              max={FILTER_PRESETS.length - 1}
              format={(v) => FILTER_PRESETS[v].name}
              hint="Parks the filter in one place. Wandering is the normal moving filter. The V key goes to the next one. Saved with the scene"
            />
            <Stepper
              label="Filter preset goes to"
              value={state.filterFocus}
              onChange={(v) => patch({ filterFocus: v })}
              min={0}
              max={FILTER_FOCUS_NAMES.length - 1}
              format={(v) => FILTER_FOCUS_NAMES[v]}
              hint="The whole mix, or just one module. The G key goes to the next one"
            />
            <Stepper
              label="Filter glide"
              value={state.filterGlide}
              onChange={(v) => patch({ filterGlide: v })}
              min={0}
              max={16}
              format={(v) => (v === 0 ? 'at once' : `${v} ${v === 1 ? 'beat' : 'beats'}`)}
              hint="How long a preset takes to arrive"
            />
          </Section>

          <Section title="Changing scenes">
            <Stepper
              label="Say the next scene ahead"
              value={state.nextSceneAhead}
              onChange={(v) => patch({ nextSceneAhead: v })}
              min={0}
              max={8}
              format={(v) => (v === 0 ? 'Off' : v === 1 ? '1 bar before' : `${v} bars before`)}
              hint="When a scene is set to move on by itself, MidiBed says which scene is coming this many bars before it happens"
            />
            <Stepper
              label="Scenes change at"
              value={state.sceneChangeAt}
              onChange={(v) => patch({ sceneChangeAt: v })}
              min={0}
              max={SCENE_CHANGE_NAMES.length - 1}
              format={(v) => SCENE_CHANGE_NAMES[v]}
              hint="When a scene or journey you ask for while playing takes over. The end of the scene follows the scene's own length if it has one, otherwise the end of the progression. The Y key changes this"
            />
          </Section>

          <Section title="Ending">
            <Stepper
              label="Stop style"
              value={state.ending.style}
              onChange={(v) => patch({ ending: { ...state.ending, style: v } })}
              min={0}
              max={3}
              format={(v) => STOP_STYLE_NAMES[v] ?? ''}
              hint="What the Stop button, the magic tap and the S key do. Press stop again while an ending is waiting to stop at once. The T key changes this"
            />
            <Stepper
              label="Ending shape"
              value={state.ending.fade}
              onChange={(v) => patch({ ending: { ...state.ending, fade: v } })}
              min={0}
              max={2}
              format={(v) => ENDING_FADE_NAMES[v] ?? ''}
            />
            <Stepper
              label="Last chord rings for"
              value={state.ending.holdBeats}
              onChange={(v) => patch({ ending: { ...state.ending, holdBeats: v } })}
              min={0}
              max={32}
              step={2}
              bigStep={8}
              format={(v) => (v === 0 ? 'off, everything stops on the last bar line' : `${v} beats`)}
              hint="After the last bar line the bass, pad and keys keep playing the last chord for this many beats, then let go, instead of ending in silence. A good way into a transition"
            />
            <Toggle
              label="Final kick on the last downbeat"
              value={state.ending.finalHit}
              onChange={(v) => patch({ ending: { ...state.ending, finalHit: v } })}
            />
            <Toggle
              label="Ending noise on the last downbeat"
              value={state.ending.noise}
              onChange={(v) => patch({ ending: { ...state.ending, noise: v } })}
            />
            <Stepper
              label="Ending noise sound"
              value={state.ending.noiseShape}
              onChange={(v) => patch({ ending: { ...state.ending, noiseShape: v } })}
              min={0}
              max={4}
              format={(v) => NOISE_SHAPE_NAMES[v] ?? ''}
            />
            <Stepper
              label="Ending noise from"
              value={state.ending.noiseSource}
              onChange={(v) => patch({ ending: { ...state.ending, noiseSource: v } })}
              min={0}
              max={1}
              format={(v) => (v === 0 ? 'The noise generator' : 'A swell from a sound pack')}
              hint="With a pack swell the sound starts from its loudest part on the last downbeat"
            />
            {state.ending.noiseSource === 1 &&
              renderPackPick('Ending noise', state.ending.noisePackId, state.ending.noisePackGroup, (p) =>
                patch({ ending: { ...state.ending, noisePackId: p.packId, noisePackGroup: p.packGroup } }),
              )}
            <Stepper
              label="Ending noise level"
              value={state.ending.noiseLevel}
              onChange={(v) => patch({ ending: { ...state.ending, noiseLevel: v } })}
              min={0}
              max={100}
              step={5}
              format={(v) => `${v} percent`}
            />
          </Section>

          <Section title="Tempo and swing">
            <Stepper label="Tempo" value={state.bpm} onChange={(v) => patch({ bpm: v })} min={40} max={200} bigStep={10} format={(v) => `${v} BPM`} />
            <Stepper label="Swing" value={state.swing} onChange={(v) => patch({ swing: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} />
          </Section>

            </>
          )}
          {tab === 'parts' && (
            <>
          <Section title="Part" fixed>
            <Note>
              Choose a part. Every part shows the same headings in the same order: where it goes, sound, level and fade, what it plays, how it moves. Breathing, the chords and the key are on the Scene tab.
            </Note>
            <Stepper
              label="Part"
              value={partIdx}
              onChange={(v) => setPartIdx(Math.max(0, Math.min(PARTS.length - 1, v)))}
              min={0}
              max={PARTS.length - 1}
              format={(v) => LAYER_NAMES[PARTS[v]]}
              hint="Swipe up or down to choose which part's settings are shown below"
            />
            <Toggle label={`${partName} on`} value={partIsOn} onChange={(v) => setPartOn(part, v)} />
            <Toggle
              label={`Solo ${partName}`}
              value={state.solo === part}
              onChange={(v) => setSolo(v ? part : null)}
              hint="Hear only this part while you work on it. Not saved"
            />
          </Section>

          {part === 'weave' && renderWeave()}
          {part !== 'weave' && (
            <>
          <Section title={`${partName}: where it goes`}>
            {part === 'bass' && (
              <Stepper label="Bass drone MIDI channel" value={state.drone.channel} onChange={(v) => patchDrone({ channel: v })} min={0} max={15} format={channelText} hint="Which MIDI channel the bass drone plays on. Its sound changes go to the same channel" />
            )}
            {part === 'pad' && (
              <Stepper label="Pad MIDI channel" value={state.pad.channel} onChange={(v) => patchPad({ channel: v })} min={0} max={15} format={channelText} hint="Which MIDI channel the chords play on. Use the bass drone channel to play both with one sound" />
            )}
            {part === 'keys' && (
              <Stepper label="Keys MIDI channel" value={state.keys.channel} onChange={(v) => patchKeys({ channel: v })} min={0} max={15} format={channelText} hint="Which MIDI channel the keys play on. Another app, or the built-in electric piano, hears them there" />
            )}
            {part === 'dancer' && (
              <>
                <Stepper label="MidiDancer MIDI channel" value={state.dancer.channel} onChange={(v) => patchDancer({ channel: v })} min={0} max={15} format={channelText} hint="Which MIDI channel MidiDancer plays on" />
                <Toggle
                  label="MidiDancer plays the Keys' electric piano"
                  value={state.dancer.channel === state.keys.channel}
                  onChange={(v) => patchDancer({ channel: v ? state.keys.channel : defaultDancer.channel })}
                  hint="Puts MidiDancer on the Keys' MIDI channel, so the built-in electric piano (its type, tone, effects and level) is the MidiDancer voice. Switch off 'send to other apps' under it if another app should not play it too. Off puts MidiDancer back on its own channel"
                />
              </>
            )}
            {part === 'loops' && (
              <Stepper label="Loops MIDI channel" value={state.loops.channel} onChange={(v) => patchLoops({ channel: v })} min={0} max={15} format={channelText} />
            )}
            {part === 'drums' && (
              <Note>Each drum has its own note and channel, in its own section under what it plays, below.</Note>
            )}
            <Toggle
              label={`${partName}: send to other apps`}
              value={state.outputs[part].midi}
              onChange={(v) => setPartOutput(part, { midi: v })}
              hint="Off: this part is not sent out as MIDI, so other apps do not hear it"
            />
            {part !== 'loops' && (
              <Toggle
                label={`${partName}: play in the built-in sound`}
                value={state.outputs[part].synth}
                onChange={(v) => setPartOutput(part, { synth: v })}
                hint="Off: MidiBed's own sound does not play this part. The Built-in test sound switch on the Setup tab silences all of it"
              />
            )}
          </Section>

          <Section title={`${partName}: what it plays`}>
            {part === 'bass' && (
              <>
            <Toggle
              label="Bass follows chords"
              value={state.drone.follow}
              onChange={(v) => patchDrone({ follow: v })}
              hint="Off: the bass stays on the key note. On: it plays the root of each chord of the harmony, changing with the chords"
            />
            <Toggle label="Add octave" value={state.drone.octave} onChange={(v) => patchDrone({ octave: v })} />
            <Toggle
              label="Add fifth"
              value={state.drone.fifth}
              onChange={(v) => patchDrone({ fifth: v })}
              hint="For a root and fifth drone, turn this on and turn the octave off"
            />
            <Stepper
              label="Bass rhythm"
              value={state.drone.rhythm}
              onChange={(v) => patchDrone({ rhythm: v })}
              min={0}
              max={BASS_RHYTHM_NAMES.length - 1}
              format={(v) => BASS_RHYTHM_NAMES[v]}
              hint="Steady drone holds its notes. Plays on the kick puts a bass note on each kick hit. Plays between the kicks puts one halfway between kick hits. It follows the Kick drum's pattern, even when the kick is out in a breakdown. Saved with the scene"
            />
            {state.drone.rhythm > 0 && (
              <>
                <Stepper
                  label="Bass note length"
                  value={state.drone.rhythmLength}
                  onChange={(v) => patchDrone({ rhythmLength: v })}
                  min={10}
                  max={100}
                  step={10}
                  format={(v) => `${v} percent of the gap to the next kick`}
                />
                <Stepper
                  label="Bass rhythm notes"
                  value={state.drone.rhythmNotes}
                  onChange={(v) => patchDrone({ rhythmNotes: v })}
                  min={0}
                  max={BASS_NOTES_NAMES.length - 1}
                  format={(v) => BASS_NOTES_NAMES[v]}
                  hint="All the bass notes plays the root with the octave and fifth switched on above"
                />
                <Stepper
                  label="Bass colour notes"
                  value={state.drone.colorChance}
                  onChange={(v) => patchDrone({ colorChance: v })}
                  min={0}
                  max={100}
                  step={5}
                  format={(v) => (v === 0 ? 'off' : `${v} percent of the notes`)}
                  hint="Now and then the bass plays a different note instead of the root: a step below it, or a note of the related key. The first note of each bar always stays on the root"
                />
                {state.drone.colorChance > 0 && (
                  <>
                    <Toggle label="Colour: a step below the root" value={state.drone.colorBelow} onChange={(v) => patchDrone({ colorBelow: v })} hint="In A minor, that is G" />
                    {state.drone.colorBelow && (
                      <Stepper
                        label="The step below is"
                        value={state.drone.colorStep}
                        onChange={(v) => patchDrone({ colorStep: v })}
                        min={0}
                        max={COLOR_STEP_NAMES.length - 1}
                        format={(v) => COLOR_STEP_NAMES[v]}
                        hint="A whole step is always two semitones down. The next note down the scale stays inside the key: a half step in a major key (B under C), a whole step in a minor key"
                      />
                    )}
                    <Toggle label="Colour: the root of the related key" value={state.drone.colorRelRoot} onChange={(v) => patchDrone({ colorRelRoot: v })} hint="Over A minor, C, the root of the related major. Over a major chord such as C, A, the root of the related minor" />
                    <Toggle label="Colour: the third of the related key" value={state.drone.colorRelThird} onChange={(v) => patchDrone({ colorRelThird: v })} hint="Over A minor, E, the third of the related major. Over a major chord, the chord's own third" />
                  </>
                )}
                {state.drone.rhythm === 1 && (
                  <Stepper
                    label="Bass uses"
                    value={state.drone.rhythmSkip}
                    onChange={(v) => patchDrone({ rhythmSkip: v })}
                    min={0}
                    max={BASS_SKIP_NAMES.length - 1}
                    format={(v) => BASS_SKIP_NAMES[v]}
                  />
                )}
              </>
            )}
            <Stepper label="Bass drone velocity" value={state.drone.velocity} onChange={(v) => patchDrone({ velocity: v })} min={1} max={127} step={5} />
            <Stepper
              label="Retrigger every"
              value={state.drone.retriggerBars}
              onChange={(v) => patchDrone({ retriggerBars: v })}
              min={0}
              max={32}
              format={(v) => (v === 0 ? 'never' : `${v} bars`)}
            />
            {(() => {
              const text = state.drone.follow
                ? `Follows the chords: ${droneChords(state).map((c) => c.map(noteName).join(' ')).join(', then ')}`
                : `Plays ${droneNotes({ ...state.drone, root: keyRoot(state) }).map(noteName).join(' ')}`;
              return (
                <Text style={styles.note} accessibilityLabel={text}>
                  {text}
                </Text>
              );
            })()}
              </>
            )}
            {part === 'pad' && (
              <>
            <Toggle
              label="Pad follows chords"
              value={state.pad.follow}
              onChange={(v) => patchPad({ follow: v })}
              hint="On: plays each chord of the harmony in turn. Off: one steady chord on the key. With the Fifth only chord type, that is a fifths drone"
            />
            <Stepper label="Chord type" value={state.pad.style} onChange={(v) => patchPad({ style: v })} min={0} max={STYLE_NAMES.length - 1} format={(v) => STYLE_NAMES[v]} hint="Fifth only plays just the root and the fifth" />
            <Stepper label="Lowest pad note" value={state.pad.register} onChange={(v) => patchPad({ register: v })} min={36} max={72} bigStep={12} format={noteName} hint="Where the pad sits. The bass drone stays low." />
            <Toggle label="Smooth voice leading" value={state.pad.voiceLead} onChange={(v) => patchPad({ voiceLead: v })} hint="Each chord moves as little as possible from the last one" />
            <Toggle label="Open spread voicing" value={state.pad.spread} onChange={(v) => patchPad({ spread: v })} hint="Lifts the second note an octave. With smooth voice leading it applies to the first chord only" />
            <Stepper label="Strum" value={state.pad.strumMs} onChange={(v) => patchPad({ strumMs: v })} min={0} max={300} step={10} format={(v) => (v === 0 ? 'none' : `${v} milliseconds`)} />
            <Stepper label="Pad velocity" value={state.pad.velocity} onChange={(v) => patchPad({ velocity: v })} min={1} max={127} step={5} />
            <Stepper label="Pad humanize" value={state.pad.humanize} onChange={(v) => patchPad({ humanize: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} />
              </>
            )}
            {part === 'keys' && (
              <>
                <Note>
                  A rhythmic electric piano that comps the chords of the harmony loop, in time with the bed. The pad stays smooth and sustained; the keys are where the rhythm is. Pick a pattern, or use the generator to spread hits over steps like the drums. Saved in each scene, except the channel.
                </Note>
                <Stepper
                  label="Keys play"
                  value={state.keys.follow}
                  onChange={(v) => patchKeys({ follow: v })}
                  min={0}
                  max={KEYS_FOLLOW_NAMES.length - 1}
                  format={(v) => KEYS_FOLLOW_NAMES[v]}
                  hint="Its own pattern, or locked to a drum: a chord on each kick hit, between the kick hits, or on the snare. It follows that drum's pattern, even when the drum is out in a breakdown"
                />
                {(state.keys.follow === 1 || state.keys.follow === 3) && (
                  <Stepper label="Keys use" value={state.keys.followSkip} onChange={(v) => patchKeys({ followSkip: v })} min={0} max={KEYS_SKIP_NAMES.length - 1} format={(v) => KEYS_SKIP_NAMES[v]} />
                )}
                <Stepper
                  label="Keys pattern"
                  value={state.keys.rhythm}
                  onChange={(v) => patchKeys({ rhythm: v })}
                  min={0}
                  max={KEYS_RHYTHMS.length - 1}
                  format={(v) => KEYS_RHYTHMS[v].name}
                  hint="Offbeat stabs, Charleston, skank, pushed, dotted eighths, tresillo and more. The first choice is the generator"
                />
                {state.keys.rhythm === 0 && (
                  <>
                    <Stepper label="Keys hits" value={state.keys.hits} onChange={(v) => patchKeys({ hits: v })} min={0} max={state.keys.steps} hint="How many chord hits are spread evenly over the steps" />
                    <Stepper label="Keys steps" value={state.keys.steps} onChange={(v) => patchKeys({ steps: v, hits: Math.min(state.keys.hits, v) })} min={4} max={32} hint="Sixteenth notes in the pattern. 16 is one bar, 32 is two" />
                  </>
                )}
                <Stepper
                  label="Keys rotation"
                  value={state.keys.rotation}
                  onChange={(v) => patchKeys({ rotation: v })}
                  min={0}
                  max={Math.max(1, state.keys.rhythm > 0 ? KEYS_RHYTHMS[state.keys.rhythm].steps : state.keys.steps) - 1}
                  hint="Slides the whole pattern later by this many sixteenths"
                />
                <View accessible accessibilityLabel="Keys pattern" accessibilityValue={{ text: keysPatternText(state.keys) }}>
                  <Text style={styles.pattern}>{keysPatternText(state.keys)}</Text>
                </View>
                <Stepper label="Keys velocity" value={state.keys.velocity} onChange={(v) => patchKeys({ velocity: v })} min={1} max={127} step={5} bigStep={10} hint="The keys stay in the background, so quiet is usually right" />
                <Stepper label="Keys chance" value={state.keys.probability} onChange={(v) => patchKeys({ probability: v })} min={10} max={100} step={10} format={(v) => `${v} percent`} hint="Chance that each hit plays" />
                <Stepper label="Keys humanize" value={state.keys.humanize} onChange={(v) => patchKeys({ humanize: v })} min={0} max={100} step={5} format={(v) => (v === 0 ? 'none' : `${v} percent`)} />
                <Stepper label="Chord rings for" value={state.keys.length} onChange={(v) => patchKeys({ length: v })} min={10} max={150} step={5} format={(v) => `${v} percent of the gap to the next hit`} hint="Short is staccato stabs; long lets chords run into each other" />
                <Stepper label="Keys strum" value={state.keys.strumMs} onChange={(v) => patchKeys({ strumMs: v })} min={0} max={80} step={2} format={(v) => (v === 0 ? 'none, all together' : `${v} milliseconds`)} />
                <Stepper label="Keys chord type" value={state.keys.style} onChange={(v) => patchKeys({ style: v })} min={0} max={STYLE_NAMES.length - 1} format={(v) => STYLE_NAMES[v]} hint="Seventh and Add 9 sound most like a Rhodes" />
                <Stepper label="Lowest keys note" value={state.keys.register} onChange={(v) => patchKeys({ register: v })} min={36} max={84} bigStep={12} format={noteName} hint="Where the keys sit. Middle C is 60. A narrow register stays out of the way" />
                <Toggle label="Keys smooth voice leading" value={state.keys.voiceLead} onChange={(v) => patchKeys({ voiceLead: v })} hint="Each chord moves as little as possible from the last one" />
                <Stepper label="Suspended chords" value={state.keys.susChance} onChange={(v) => patchKeys({ susChance: v })} min={0} max={100} step={10} format={(v) => (v === 0 ? 'never' : `${v} percent of hits`)} hint="Now and then a hit plays the sus 4 version of its chord" />
                <Section inner title="Keys: more settings">
                  <Stepper label="Keys ghost hits" value={state.keys.ghostHits} onChange={(v) => patchKeys({ ghostHits: v })} min={0} max={state.keys.steps} hint="A second, quiet pattern on the steps the main one leaves free" />
                  {state.keys.ghostHits > 0 && (
                    <>
                      <Stepper label="Keys ghost rotation" value={state.keys.ghostRotation} onChange={(v) => patchKeys({ ghostRotation: v })} min={0} max={Math.max(1, state.keys.steps) - 1} />
                      <Stepper label="Keys ghost velocity" value={state.keys.ghostVelocity} onChange={(v) => patchKeys({ ghostVelocity: v })} min={1} max={127} step={5} />
                    </>
                  )}
                  <Stepper label="Keys accent every" value={state.keys.accentEvery} onChange={(v) => patchKeys({ accentEvery: v })} min={0} max={8} format={(v) => (v === 0 ? 'off' : `${v} hits`)} />
                  {state.keys.accentEvery > 1 && (
                    <>
                      <Stepper label="Keys accent starts at hit" value={state.keys.accentOffset} onChange={(v) => patchKeys({ accentOffset: v })} min={0} max={7} format={(v) => `hit ${v + 1}`} />
                      <Stepper label="Keys accent boost" value={state.keys.accentBoost} onChange={(v) => patchKeys({ accentBoost: v })} min={0} max={100} step={10} format={(v) => `${v} percent`} />
                    </>
                  )}
                  <Toggle label="Keys keep the first hit" value={state.keys.keepFirst} onChange={(v) => patchKeys({ keepFirst: v })} hint="The first hit of the pattern ignores the chance" />
                  <Stepper label="Keys timing looseness" value={state.keys.looseMs} onChange={(v) => patchKeys({ looseMs: v })} min={0} max={40} step={2} format={(v) => (v === 0 ? 'on the grid' : `up to ${v} milliseconds late`)} />
                </Section>
              </>
            )}
            {part === 'dancer' && (
              <>
                <Note>
                  Plays short phrases of single notes on the key's scale. In call and response it plays a phrase, then stays quiet for as many whole bars as the phrase took up, so you can repeat or answer it. In solo mode it keeps playing by itself. Freeze does not pause it. Saved in each scene, except the channel.
                </Note>
                <Stepper
                  label="MidiDancer mode"
                  value={state.dancer.mode}
                  onChange={(v) => patchDancer({ mode: v })}
                  min={0}
                  max={DANCER_MODE_NAMES.length - 1}
                  format={(v) => DANCER_MODE_NAMES[v]}
                  hint="Call and response leaves space for you to answer. Solo plays by itself, so you can take a break."
                />
            <Stepper
              label="Scale"
              value={state.dancer.scale}
              onChange={(v) => patchDancer({ scale: v })}
              min={0}
              max={SCALES.length - 1}
              format={(v) =>
                v === 0 ? `Automatic, ${SCALES[resolveScale(0, state.harmony.mode)].name}` : SCALES[v].name
              }
              hint="Automatic picks a pentatonic scale to suit the mode. Scales with odd intervals sound best over a steady bass drone."
            />
            <Stepper label="Density" value={state.dancer.density} onChange={(v) => patchDancer({ density: v })} min={0} max={100} step={10} format={(v) => `${v} percent`} hint="How many notes in a phrase, from 2 to 10" />
            <Stepper label="Busyness" value={state.dancer.busyness} onChange={(v) => patchDancer({ busyness: v })} min={0} max={100} step={10} format={(v) => `${v} percent short notes`} hint="How many of the notes are short rather than long" />
            <Stepper label="Rests" value={state.dancer.rests} onChange={(v) => patchDancer({ rests: v })} min={0} max={100} step={10} format={(v) => `${v} percent`} hint="Chance of a gap before each note" />
            <Stepper label="Contour" value={state.dancer.contour} onChange={(v) => patchDancer({ contour: v })} min={0} max={CONTOUR_NAMES.length - 1} format={(v) => CONTOUR_NAMES[v]} />
            <Stepper label="Range" value={state.dancer.octaves} onChange={(v) => patchDancer({ octaves: v })} min={1} max={3} format={(v) => `${v} ${v === 1 ? 'octave' : 'octaves'}`} />
            <Stepper label="Register (centre note)" value={state.dancer.register} onChange={(v) => patchDancer({ register: v })} min={36} max={96} bigStep={12} format={noteName} />
            <Stepper label="MidiDancer velocity" value={state.dancer.velocity} onChange={(v) => patchDancer({ velocity: v })} min={1} max={127} bigStep={10} />
            <Stepper label="Legato" value={state.dancer.legato} onChange={(v) => patchDancer({ legato: v })} min={0} max={100} step={10} format={(v) => (v === 0 ? 'none, notes are separate' : v === 100 ? 'full, each note holds into the next' : `${v} percent joined`)} hint="Joins notes that follow straight on from one another, so a mono or sampled sound connects them instead of breathing between them" />
            <Stepper label="Humanize" value={state.dancer.humanize} onChange={(v) => patchDancer({ humanize: v })} min={0} max={100} step={10} format={(v) => (v === 0 ? 'none' : `${v} percent`)} hint="Varies how hard each note is played, with a gentle swell across the phrase, like breath pressure" />
            <Stepper label="Breath" value={state.dancer.breath} onChange={(v) => patchDancer({ breath: v })} min={0} max={100} step={10} format={(v) => (v === 0 ? 'off' : `${v} percent`)} hint="The sound swells and dies away with each run of notes, like a wind player's breath. Best with a wind sound" />
            {state.dancer.breath > 0 && (
              <Stepper label="Breath sent as" value={state.dancer.breathCC} onChange={(v) => patchDancer({ breathCC: v })} min={0} max={BREATH_CC_NAMES.length - 1} format={(v) => BREATH_CC_NAMES[v]} hint="Expression works with most sounds. If you hear no swell, try breath" />
            )}
            <Stepper label="Vibrato depth" value={state.dancer.vibratoDepth} onChange={(v) => patchDancer({ vibratoDepth: v })} min={0} max={100} step={5} format={(v) => (v === 0 ? 'off' : `${v} cents`)} hint="A gentle wobble in the pitch, like a flute player's. Zero is off" />
            {state.dancer.vibratoDepth > 0 && (
              <>
                <Stepper label="Vibrato rate" value={state.dancer.vibratoRate} onChange={(v) => patchDancer({ vibratoRate: v })} min={10} max={100} step={5} format={(v) => `${(v / 10).toFixed(1)} hertz`} />
                <Stepper label="Vibrato delay" value={state.dancer.vibratoDelay} onChange={(v) => patchDancer({ vibratoDelay: v })} min={0} max={1500} step={50} bigStep={250} format={(v) => (v === 0 ? 'none' : `${v} milliseconds`)} hint="How long after a note starts the vibrato begins" />
                <Stepper label="Vibrato sent as" value={state.dancer.vibratoMode} onChange={(v) => patchDancer({ vibratoMode: v })} min={0} max={VIBRATO_MODE_NAMES.length - 1} format={(v) => VIBRATO_MODE_NAMES[v]} hint="Pitch bend works with any sound. Mod wheel lets a sound that has its own vibrato do it" />
              </>
            )}
            <Stepper label="Pitch bend range of the sound" value={state.dancer.bendRange} onChange={(v) => patchDancer({ bendRange: v })} min={1} max={24} format={(v) => `${v} ${v === 1 ? 'semitone' : 'semitones'}`} hint="Set this to the pitch bend range of the receiving sound. Two is the usual default" />
            <Stepper label="Bend chance" value={state.dancer.bendChance} onChange={(v) => patchDancer({ bendChance: v })} min={0} max={100} step={10} format={(v) => `${v} percent of notes`} />
            <Stepper label="Scoop up from" value={state.dancer.scoop} onChange={(v) => patchDancer({ scoop: v })} min={0} max={400} step={10} bigStep={50} format={(v) => (v === 0 ? 'off' : `${v} cents below`)} hint="A note starts below its pitch and slides up into it" />
            {state.dancer.scoop > 0 && (
              <Stepper label="Scoop time" value={state.dancer.scoopTime} onChange={(v) => patchDancer({ scoopTime: v })} min={30} max={500} step={10} bigStep={50} format={(v) => `${v} milliseconds`} />
            )}
            <Stepper label="Fall off by" value={state.dancer.fall} onChange={(v) => patchDancer({ fall: v })} min={0} max={600} step={10} bigStep={50} format={(v) => (v === 0 ? 'off' : `${v} cents`)} hint="The last note of a phrase drops in pitch as it ends, before a rest. It never happens in the middle of a joined run" />
            {state.dancer.fall > 0 && (
              <Stepper label="Fall time" value={state.dancer.fallTime} onChange={(v) => patchDancer({ fallTime: v })} min={30} max={600} step={10} bigStep={50} format={(v) => `${v} milliseconds`} />
            )}
            <Stepper label="Dip on long notes" value={state.dancer.dip} onChange={(v) => patchDancer({ dip: v })} min={0} max={300} step={10} bigStep={50} format={(v) => (v === 0 ? 'off' : `${v} cents`)} hint="A long note, a beat and a half or more, occasionally sags down in pitch partway through and comes back" />
            {state.dancer.dip > 0 && (
              <>
                <Stepper label="Dip chance" value={state.dancer.dipChance} onChange={(v) => patchDancer({ dipChance: v })} min={10} max={100} step={10} format={(v) => `${v} percent of long notes`} />
                <Stepper label="Dip time" value={state.dancer.dipTime} onChange={(v) => patchDancer({ dipTime: v })} min={50} max={600} step={10} bigStep={50} format={(v) => `${v} milliseconds each way`} />
              </>
            )}
            <Stepper label="Longest phrase" value={state.dancer.maxBars} onChange={(v) => patchDancer({ maxBars: v })} min={1} max={4} format={(v) => `${v} ${v === 1 ? 'bar' : 'bars'}`} />
            <Stepper
              label="Last note holds for at least"
              value={state.dancer.lastHold}
              onChange={(v) => patchDancer({ lastHold: v })}
              min={0}
              max={32}
              step={1}
              bigStep={4}
              format={(v) => (v === 0 ? 'as the phrase made it' : `${v} ${v === 1 ? 'beat' : 'beats'}`)}
              hint="Makes the last note of each phrase long. It rings on into the quiet after the phrase, and stops before the next phrase can start"
            />
            <Stepper
              label="Soften the last notes"
              value={state.dancer.fadeNotes}
              onChange={(v) => patchDancer({ fadeNotes: v })}
              min={0}
              max={6}
              format={(v) => (v === 0 ? 'off' : `the last ${v} ${v === 1 ? 'note' : 'notes'}`)}
              hint="The final notes are played with less and less force, the very last the softest, so the sound eases off and its attack softens. This changes each note's velocity; it is not a volume fade"
            />
            {state.dancer.fadeNotes > 0 && (
              <Stepper label="How much softer" value={state.dancer.fadeDepth} onChange={(v) => patchDancer({ fadeDepth: v })} min={10} max={90} step={5} format={(v) => `the last note ${v} percent softer`} />
            )}
            <Stepper label="Phrase starts" value={state.dancer.start} onChange={(v) => patchDancer({ start: v })} min={0} max={START_NAMES.length - 1} format={(v) => START_NAMES[v]} />
            <Stepper
              label="Phrases begin on"
              value={state.dancer.startNote}
              onChange={(v) => patchDancer({ startNote: v })}
              min={0}
              max={START_NOTE_NAMES.length - 1}
              format={(v) => START_NOTE_NAMES[v]}
              hint="Which note a phrase starts on. The contour setting tends to start every phrase around the same note. Spread out gives each phrase in the set its own starting note, and the same note is never played twice running when it picks at random"
            />
            <Stepper
              label="Passing notes"
              value={state.dancer.colour}
              onChange={(v) => patchDancer({ colour: v })}
              min={0}
              max={60}
              step={5}
              format={(v) => (v === 0 ? 'none, only the scale' : `${v} percent of the short notes`)}
              hint="Now and then a short note moves to a close note of the scene's mode that the pentatonic scale leaves out, so the line gains a few more notes that still fit the root and the mode. Held notes and the last note of a phrase stay on the scale"
            />
            {state.dancer.mode === 0 ? (
              <Stepper label="Response space" value={state.dancer.spaceMult} onChange={(v) => patchDancer({ spaceMult: v })} min={1} max={4} format={(v) => (v === 1 ? 'as long as the phrase' : `${v} times the phrase`)} hint="Counted in whole bars, from the bar line before the phrase starts" />
            ) : (
              <>
                <Stepper label="Rest between phrases" value={state.dancer.restBars} onChange={(v) => patchDancer({ restBars: v })} min={0} max={4} format={(v) => (v === 0 ? 'none, the next phrase follows straight on' : v === 1 ? '1 bar' : `${v} bars`)} hint="Whole bars of quiet after each phrase" />
                <Stepper label="Thin out over time" value={state.dancer.thin} onChange={(v) => patchDancer({ thin: v })} min={0} max={100} step={10} format={(v) => (v === 0 ? 'none, always the same density' : `${v} percent sparser at the quietest`)} hint="Use with the next phrase set to back and forth: it moves between sparse and busy phrases" />
                <Toggle label="Carry on through scene changes" value={state.dancer.carryOn} onChange={(v) => patchDancer({ carryOn: v })} hint="On: keeps playing across a scene change, in the new scene's key and scale. Off: starts again on the new scene's first bar" />
              </>
            )}
            <Stepper label="Next phrase" value={state.dancer.pick} onChange={(v) => patchDancer({ pick: v })} min={0} max={PICK_NAMES.length - 1} format={(v) => PICK_NAMES[v]} />
            <Stepper label="Phrases" value={state.dancer.seed} onChange={(v) => patchDancer({ seed: v })} min={1} max={9999} format={(v) => `set ${v}`} hint="Each number is a different set of phrases with the same settings. Swipe up for a new one, down to go back" />
            {(() => {
              const first = makePhrases(state.dancer, state.harmony.mode, keyRoot(state))[0];
              const text = describePhrase(first, state.dancer.spaceMult, state.dancer.mode, state.dancer.restBars);
              return (
                <Text style={styles.note} accessibilityLabel={`First phrase: ${text}`}>
                  {`First phrase: ${text}`}
                </Text>
              );
            })()}
              </>
            )}
            {part === 'drums' && (
              <Note>
                Each drum is its own section below, with its note, channel and pattern. The master Percussion layer switch is on the Live tab and at the top of this page.
              </Note>
            )}
            {part === 'loops' && (
              <Note>The loop settings follow, in the next section.</Note>
            )}
          </Section>

          {part === 'drums' && (
            <>
          <Section title="Drum" fixed>
            <Stepper
              label="Groove"
              value={grooveSel}
              onChange={setGrooveIdx}
              min={0}
              max={GROOVES.length - 1}
              format={(v) => `${GROOVES[v].name}${isUserGroove(GROOVES[v]) ? ', mine' : ''}`}
              hint="Swipe up or down to look, then double tap to use it in this scene. It sets the drum patterns and the swing, keeps your drum sounds, and can be undone"
              onChoose={applyKitGroove}
            />
            <View accessible accessibilityLabel="About this groove" accessibilityValue={{ text: GROOVES[grooveSel].about }}>
              <Text style={styles.note}>{GROOVES[grooveSel].about}</Text>
            </View>
            <Stepper
              label="Extra drums in a groove"
              value={state.grooveThin}
              onChange={(v) => patch({ grooveThin: v })}
              min={0}
              max={THIN_NAMES.length - 1}
              format={(v) => THIN_NAMES[v]}
              hint="How sparse the hat, shaker, tambourine and toms are when you apply a groove. Sparser plays fewer of their hits, drops the ghost notes and the toms, and the last level keeps only the kick and snare. The kick and snare stay as written"
            />
            {grooveMemory !== null && <ActionButton label="Undo the groove" onPress={undoKitGroove} />}
            <View style={styles.nameBox}>
              <Text style={styles.note} accessibilityElementsHidden importantForAccessibility="no">Name for my groove</Text>
              <TextInput
                style={styles.nameInput}
                value={grooveName}
                onChangeText={setGrooveName}
                accessibilityLabel="Name for my groove"
                accessibilityHint={state.readHints ? "Type a name, then use the save button. Leave it empty for a number" : undefined}
                maxLength={40}
                autoCorrect={false}
                placeholderTextColor={colors.dim}
                onBlur={() => {
                  engine.reclaimKeys();
                  refreshSoon();
                }}
              />
            </View>
            <ActionButton
              label="Save the current drums as my groove"
              hint="Keeps every drum's pattern, whether it is switched on or muted, and the swing as they are now, under the name above. It joins the Groove list. A groove of yours with the same name is replaced"
              onPress={saveMyGroove}
            />
            {isUserGroove(GROOVES[grooveSel]) && <ActionButton label={`Remove my groove ${GROOVES[grooveSel].name}`} onPress={removeMyGroove} />}
            {grooveNote ? (
              <View accessible accessibilityLabel="Groove status" accessibilityValue={{ text: grooveNote }}>
                <Text style={styles.note}>{grooveNote}</Text>
              </View>
            ) : null}
            <ActionButton
              label="Silence all drum patterns"
              hint="Sets every drum's hits to 0 in this scene, so you can build a groove up one drum at a time"
              onPress={silenceDrums}
            />
            {silencedMemory !== null && <ActionButton label="Bring the drum patterns back" onPress={unsilenceDrums} />}
            <Stepper
              label="Drum"
              value={Math.min(drumIdx, state.drums.length - 1)}
              onChange={(v) => setDrumIdx(Math.max(0, Math.min(state.drums.length - 1, v)))}
              min={0}
              max={state.drums.length - 1}
              format={(v) => `${state.drums[v].name}${state.drums[v].enabled ? '' : ', off'}`}
              hint="Swipe up or down to choose which drum's settings are shown below"
            />
          </Section>
          {state.drums.map((d, i) => i !== Math.min(drumIdx, state.drums.length - 1) ? null : (
            <Section key="drum-settings" title={d.name} fixed>
              <Toggle label={`${d.name} on`} value={d.enabled} onChange={(v) => patchDrum(i, { enabled: v })} />
              <Stepper
                label={`${d.name} note`}
                value={d.note}
                onChange={(v) =>
                  patchDrum(i, { note: drumProfile.drumNotes ? stepDrumNote(drumProfile, d.note, v > d.note ? 1 : -1) : v })
                }
                min={0}
                max={127}
                bigStep={drumProfile.drumNotes ? undefined : 10}
                format={noteLabel}
                hint="MIDI note sent. With the General MIDI profile this steps between named drums only."
              />
              <Stepper label={`${d.name} MIDI channel`} value={d.channel} onChange={(v) => patchDrum(i, { channel: v })} min={0} max={15} format={channelText} hint="Channel 10 is General MIDI drums." />
              <ActionButton flick label={`Play ${d.name} test hit`} hint="Sends this note on this channel once, to check what the other app does with it" onPress={() => engine.sendNote(d.channel, d.note, d.velocity, 200, 6)} />
              <Stepper
                label={`${d.name} rhythm`}
                value={d.rhythm}
                onChange={(v) => patchDrum(i, { rhythm: Math.max(0, Math.min(RHYTHMS.length - 1, v)), rotation: 0, custom: '' })}
                min={0}
                max={RHYTHMS.length - 1}
                format={(v) => RHYTHMS[v].name}
                hint="Euclidean spreads the hits evenly (hits, steps, rotation below). The others are real rhythms such as the claves and the 12 step bell. A rotation of half the steps turns a 3-2 clave into a 2-3. Changing hits or steps goes back to Euclidean"
              />
              <Stepper
                label={`${d.name} hits`}
                value={d.custom ? countOf(d.custom, 'x') : d.rhythm > 0 ? RHYTHMS[d.rhythm].hits.length : d.hits}
                onChange={(v) => patchDrum(i, { hits: v, steps: patternSteps(d), rhythm: 0, custom: '' })}
                min={0}
                max={patternSteps(d)}
              />
              <Stepper
                label={`${d.name} steps`}
                value={patternSteps(d)}
                onChange={(v) => patchDrum(i, { steps: v, hits: Math.min(d.custom ? countOf(d.custom, 'x') : d.rhythm > 0 ? RHYTHMS[d.rhythm].hits.length : d.hits, v), rhythm: 0, custom: '' })}
                min={2}
                max={32}
                hint="Loop length in sixteenth notes. Different lengths drift against each other."
              />
              <Stepper
                label={`${d.name} rotation`}
                value={d.rotation}
                onChange={(v) => patchDrum(i, { rotation: v })}
                min={0}
                max={Math.max(0, patternSteps(d) - 1)}
              />
              <Stepper label={`${d.name} velocity`} value={d.velocity} onChange={(v) => patchDrum(i, { velocity: v })} min={1} max={127} step={5} />
              <Stepper label={`${d.name} chance`} value={d.probability} onChange={(v) => patchDrum(i, { probability: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} />
              <View
                accessible
                accessibilityLabel={`${d.name} pattern`}
                accessibilityValue={{ text: d.custom ? describeText(d.custom, d.rotation) : d.rhythm > 0 ? rhythmDescribe(d.rhythm, d.rotation) : describePattern(d.hits, d.steps, d.rotation) }}
              >
                <Text style={styles.pattern}>{d.custom ? rotatedText(d.custom, d.rotation) : d.rhythm > 0 ? rhythmText(d.rhythm, d.rotation) : patternText(d.hits, d.steps, d.rotation)}</Text>
              </View>
              <Section title={`${d.name}: edit the pattern step by step`} id={`${d.name}: Edit the pattern step by step`} inner>
                <Note>Pick a step, then say what it is: off, a hit, a ghost (a quiet hit), a double, triple or four-hit roll (quick hits inside the step), or for a hat an open hit. Your edits start from the pattern above and replace it for this drum. Rotation is applied on top of your edits.</Note>
                <Stepper
                  label={`${d.name} step to edit`}
                  value={Math.min(editStep, patternSteps(d) - 1)}
                  onChange={(v) => setEditStep(v)}
                  min={0}
                  max={patternSteps(d) - 1}
                  format={(v) => `${v + 1}, ${stepName(v, patternSteps(d))}, ${STEP_STATE_NAMES[stepStateAt(patternString(d), v)]}`}
                  hint="Swipe up or down to move from step to step. Each one says where it falls in the bar and whether it is playing"
                />
                <Stepper
                  label={`${d.name} this step`}
                  value={stepStateAt(patternString(d), Math.min(editStep, patternSteps(d) - 1))}
                  onChange={(v) => patchDrum(i, { custom: withStep(d, Math.min(editStep, patternSteps(d) - 1), v as StepState) })}
                  min={0}
                  max={HAT_VOICES.includes(d.voice) ? 6 : 5}
                  format={(v) => STEP_STATE_NAMES[v]}
                  hint="Off, a hit, a ghost note (quiet, at the ghost velocity and chance set below), a double, triple or four-hit roll, or an open hat hit that rings until the next hat cuts it off"
                />
                {HAT_VOICES.includes(d.voice) && (
                  <Stepper
                    label={`${d.name} open hat note`}
                    value={d.openNote ?? 46}
                    onChange={(v) => patchDrum(i, { openNote: v })}
                    min={0}
                    max={127}
                    format={(v) => noteLabel(v)}
                    hint="The note an open hat step plays. 46 is the General MIDI open hat, for other apps. The built-in sound rings longer for it"
                  />
                )}
                <Stepper
                  label={`${d.name} roll shape`}
                  value={d.ratchetShape ?? 0}
                  onChange={(v) => patchDrum(i, { ratchetShape: v })}
                  min={0}
                  max={2}
                  format={(v) => ['Rising', 'Even', 'Fading'][v]}
                  hint="How loud the quick hits of a double, triple or four-hit step are: rising, even, or fading"
                />
                {!!d.custom && (
                  <ActionButton label={`${d.name} back to the plain pattern`} hint="Throws away your step edits and goes back to the rhythm or hits and steps above" onPress={() => patchDrum(i, { custom: '' })} />
                )}
                <View accessible={false} style={styles.nameBox}>
                  <Text style={styles.note} accessibilityElementsHidden importantForAccessibility="no">Name for saving this pattern as a rhythm</Text>
                  <TextInput
                    style={styles.nameInput}
                    value={myRhythmName}
                    onChangeText={setMyRhythmName}
                    accessibilityLabel="Rhythm name"
                    accessibilityHint={state.readHints ? "Double tap to type a name for the rhythm you save" : undefined}
                    maxLength={36}
                    autoCorrect={false}
                    placeholder="My rhythm"
                    placeholderTextColor={colors.dim}
                    onBlur={() => {
                  engine.reclaimKeys();
                  refreshSoon();
                }}
                  />
                </View>
                <ActionButton
                  label={`Save ${d.name} pattern as my rhythm`}
                  hint="Adds the hits of this pattern to the rhythm list under your name, to use on any drum. Ghost notes are not kept in a saved rhythm"
                  onPress={() => {
                    const r = addUserRhythm(state.userRhythms, patternString(d), myRhythmName);
                    if (!r) {
                      announceLater('Nothing to save, the pattern has no hits', 100);
                      return;
                    }
                    setState((s) => ({ ...s, userRhythms: r.list }));
                    setMyRhythmName('');
                    announceLater(`Saved as ${r.name}`, 100);
                  }}
                />
              </Section>
              <Section title={`${d.name}: sound of the built-in drum`} id={`${d.name}: Sound of the built-in drum`} inner>
              <Stepper label={`${d.name} built-in sound`} value={d.voice} onChange={(v) => patchDrum(i, { voice: v })} min={0} max={DRUM_TYPES.length - 1} format={(v) => DRUM_TYPES[v]} hint="Which sound the built-in drum plays for this drum, whatever its note. Another app ignores this" />
              {d.voice === SAMPLE_PACK_TYPE && (
                <>
                  <Stepper
                    label={`${d.name} sound pack`}
                    value={Math.max(0, packNames(packLibrary).indexOf(d.packId) + 1)}
                    onChange={(v) => patchDrum(i, { packId: v <= 0 ? '' : packNames(packLibrary)[v - 1], packGroup: '' })}
                    min={0}
                    max={packNames(packLibrary).length}
                    format={(v) => (v === 0 ? (packNames(packLibrary).length ? 'none chosen' : 'none added yet, see Setup') : packNames(packLibrary)[v - 1])}
                    hint="Which pack of your recorded sounds this drum plays. Add packs on the Setup tab"
                  />
                  <Stepper
                    label={`${d.name} sound group`}
                    value={Math.max(0, groupNames(packLibrary, d.packId).indexOf(d.packGroup) + 1)}
                    onChange={(v) => patchDrum(i, { packGroup: v <= 0 ? '' : groupNames(packLibrary, d.packId)[v - 1] })}
                    min={0}
                    max={groupNames(packLibrary, d.packId).length}
                    format={(v) => (v === 0 ? 'none chosen' : `${groupNames(packLibrary, d.packId)[v - 1]}, ${packLibrary.filter((p) => p.pack === d.packId && p.group === groupNames(packLibrary, d.packId)[v - 1]).length} sounds`)}
                    hint="Each hit plays one sound from this group at random, never the same twice running, louder hits favouring louder sounds. Tune and decay shape it; variation is how much the pick and pitch wander"
                  />
                </>
              )}
              <Stepper label={`${d.name} tune`} value={d.tune} onChange={(v) => patchDrum(i, { tune: v })} min={-12} max={12} format={drumTuneText} />
              <Stepper label={`${d.name} decay`} value={d.decay} onChange={(v) => patchDrum(i, { decay: v })} min={25} max={300} step={5} bigStep={25} format={(v) => `${v} percent`} hint="How long the sound rings" />
              <Stepper label={`${d.name} tone`} value={d.tone} onChange={(v) => patchDrum(i, { tone: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} hint="Darker or brighter" />
              <Stepper label={BODY_SNARE_TYPES.includes(d.voice) ? `${d.name} snappy` : `${d.name} snap`} value={d.snap} onChange={(v) => patchDrum(i, { snap: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} hint={BODY_SNARE_TYPES.includes(d.voice) ? 'How much of the noisy snare rattle is mixed in' : METAL_HAT_TYPES.includes(d.voice) ? 'How much of a tiny click there is at the start of each hit' : 'How much click, noise or attack the sound has'} />
              {BODY_SNARE_TYPES.includes(d.voice) && (
                <>
                  <Stepper label={`${d.name} body`} value={d.body ?? 50} onChange={(v) => patchDrum(i, { body: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} hint="How much of the drum's tonal thump there is, and how long it rings. Low is mostly rattle, high is a fat drum sound" />
                  <Stepper label={`${d.name} rattle length`} value={d.rattle ?? 50} onChange={(v) => patchDrum(i, { rattle: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} hint="How long the noisy rattle lasts. Low is short and dry, high is long and sizzly" />
                </>
              )}
              {METAL_HAT_TYPES.includes(d.voice) && (
                <>
                  <Stepper label={`${d.name} metal`} value={d.body ?? 50} onChange={(v) => patchDrum(i, { body: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} hint="Low is soft airy noise, high is a ringing, metallic clang like an old drum machine" />
                  <Stepper label={`${d.name} ring length`} value={d.rattle ?? 50} onChange={(v) => patchDrum(i, { rattle: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} hint="Low is a tight closed hat, high is a long open hat. A new hat always cuts off one that is still ringing" />
                </>
              )}
              <Stepper
                label={`${d.name} variation`}
                value={d.variation}
                onChange={(v) => patchDrum(i, { variation: v })}
                min={0}
                max={100}
                step={10}
                format={(v) => (v === 0 ? 'none, every hit the same' : v === 100 ? 'full, every hit a little different' : `${v} percent`)}
                hint="Noisy sounds such as shakers and hats are made from random noise, so each hit is slightly different, which can make a steady pattern sound uneven. Lower this for tight, even hits"
              />
              <Stepper label={`${d.name} sound level`} value={d.level} onChange={(v) => patchDrum(i, { level: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} />
              </Section>
              <Section title={`${d.name}: more settings`} id={`${d.name}: More settings`} inner>
              <Stepper label={`${d.name} humanize`} value={d.humanize} onChange={(v) => patchDrum(i, { humanize: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} />
              <Toggle
                label={`${d.name} always plays its first hit`}
                value={d.keepFirst}
                onChange={(v) => patchDrum(i, { keepFirst: v })}
                hint="The first hit of the pattern ignores the chance, so the downbeat is always there"
              />
              <Stepper
                label={`${d.name} accent every`}
                value={d.accentEvery}
                onChange={(v) => patchDrum(i, { accentEvery: v })}
                min={0}
                max={8}
                format={(v) => (v < 2 ? 'off' : `every ${v} hits`)}
                hint="Every Nth hit of the pattern is louder"
              />
              <Stepper
                label={`${d.name} accent starts at hit`}
                value={d.accentOffset}
                onChange={(v) => patchDrum(i, { accentOffset: v })}
                min={0}
                max={7}
                format={(v) => `hit ${v + 1}`}
                hint="With accent every 3 and this at hit 2, only the second of every three hits is accented"
              />
              <Stepper
                label={`${d.name} accent boost`}
                value={d.accentBoost}
                onChange={(v) => patchDrum(i, { accentBoost: v })}
                min={0}
                max={100}
                step={5}
                format={(v) => `${v} percent louder`}
              />
              <Stepper
                label={`${d.name} ghost notes`}
                value={d.ghostHits}
                onChange={(v) => patchDrum(i, { ghostHits: v })}
                min={0}
                max={d.steps}
                format={(v) => (v === 0 ? 'off' : `${v} hits`)}
                hint="A second, quiet pattern, spread evenly over the steps the main pattern leaves free"
              />
              <Stepper
                label={`${d.name} ghost rotation`}
                value={d.ghostRotation}
                onChange={(v) => patchDrum(i, { ghostRotation: v })}
                min={0}
                max={Math.max(0, d.steps - 1)}
              />
              <Stepper
                label={`${d.name} ghost velocity`}
                value={d.ghostVelocity}
                onChange={(v) => patchDrum(i, { ghostVelocity: v })}
                min={1}
                max={127}
                step={5}
              />
              <Stepper
                label={`${d.name} ghost chance`}
                value={d.ghostChance ?? 100}
                onChange={(v) => patchDrum(i, { ghostChance: v })}
                min={1}
                max={100}
                step={5}
                format={(v) => (v === 100 ? 'every ghost note plays' : `${v} percent of ghost notes play`)}
                hint="Each ghost note plays only this often, chosen fresh every time round, so the quiet notes come and go"
              />
              <Stepper
                label={`${d.name} timing looseness`}
                value={d.looseMs}
                onChange={(v) => patchDrum(i, { looseMs: v })}
                min={0}
                max={40}
                step={2}
                bigStep={10}
                format={(v) => (v === 0 ? 'exact' : `up to ${v} milliseconds late`)}
                hint="Each hit lands a little late, at random, so the pattern feels played instead of clocked"
              />
              <ActionButton flick label={`Play ${d.name} test hit`} hint="Sends this note on this channel once, to check what the other app does with it" onPress={() => engine.sendNote(d.channel, d.note, d.velocity, 200, 6)} />
              </Section>
            </Section>
          ))}
            </>
          )}
          {part === 'loops' && (
            <>
          <Section title="Loops: what it plays">
            <Note>
              For an app that plays its own loops, like DrumJam. MidiBed does not send notes here. It picks a loop, then starts and stops it. Which loop, and whether it plays, is saved in each scene. Turn on "Send MIDI clock" on the Setup tab so the loops follow this tempo.
            </Note>
            <Stepper
              label="Loop program"
              value={state.loops.program}
              onChange={(v) => patchLoops({ program: v }, true)}
              min={0}
              max={127}
              bigStep={10}
              hint="Swipe up or down to choose a loop or preset. Sends right away unless the loops are playing, then it changes on the spot."
            />
            {(() => {
              const favs = parseFavorites(state.loops.favorites);
              const idx = favs.indexOf(state.loops.program);
              return (
                <>
                  {favs.length > 0 && (
                    <Stepper
                      label="Loop favorite"
                      value={idx}
                      onChange={(v) => patchLoops({ program: favs[Math.max(0, v)] }, true)}
                      min={-1}
                      max={favs.length - 1}
                      format={(v) => (v < 0 ? 'current loop is not a favorite' : `program ${favs[v]}, ${v + 1} of ${favs.length}`)}
                      hint="Step through only your favorite loops"
                    />
                  )}
                  {idx < 0 ? (
                    <ActionButton label={`Add loop program ${state.loops.program} to favorites`} onPress={() => patchLoops({ favorites: addFavorite(state.loops.favorites, state.loops.program) })} />
                  ) : (
                    <ActionButton label={`Remove loop program ${state.loops.program} from favorites`} onPress={() => patchLoops({ favorites: removeFavorite(state.loops.favorites, state.loops.program) })} />
                  )}
                </>
              );
            })()}
            <Toggle label="Loops send bank select" value={state.loops.sendBank} onChange={(v) => patchLoops({ sendBank: v }, true)} />
            {state.loops.sendBank && (
              <>
                <Stepper label="Loops bank MSB" value={state.loops.bankMSB} onChange={(v) => patchLoops({ bankMSB: v }, true)} min={0} max={127} />
                <Stepper label="Loops bank LSB" value={state.loops.bankLSB} onChange={(v) => patchLoops({ bankLSB: v }, true)} min={0} max={127} />
              </>
            )}
            <Stepper
              label="Loops start control"
              value={state.loops.startCC}
              onChange={(v) => patchLoops({ startCC: v })}
              min={0}
              max={127}
              bigStep={10}
              format={(v) => (v === 0 ? 'none' : `CC ${v}`)}
              hint="The control change that starts the loops. Use the loop controls button under Where it goes to fill this in."
            />
            <Stepper
              label="Loops stop control"
              value={state.loops.stopCC}
              onChange={(v) => patchLoops({ stopCC: v })}
              min={0}
              max={127}
              bigStep={10}
              format={(v) => (v === 0 ? 'same as start' : `CC ${v}`)}
              hint="Zero means the start control is a play toggle and is sent again to stop."
            />
            <ActionButton
              flick
              label="Send loops start now"
              hint="Sends the start control once, to check that the other app reacts"
              onPress={() => state.loops.startCC > 0 && engine.sendControlChange(state.loops.channel, state.loops.startCC, 127, true)}
            />
            <ActionButton
              flick
              label="Send loops stop now"
              hint="Sends the stop control once"
              onPress={() => {
                const cc = state.loops.stopCC > 0 ? state.loops.stopCC : state.loops.startCC;
                if (cc > 0) engine.sendControlChange(state.loops.channel, cc, 127, true);
              }}
            />
            <ActionButton flick label="Send loop choice now" onPress={() => sendLoopChoice(state.loops)} />
            {state.profiles.loops === 'drumjam' && (
              <>
                <ActionButton
                  flick
                  label="Shuffle loop instruments"
                  hint="DrumJam picks different instruments for the loop that is playing (control 69)"
                  onPress={() => engine.sendControlChange(state.loops.channel, 69, 127, true)}
                />
                <ActionButton
                  flick
                  label="Shuffle loop variations"
                  hint="DrumJam picks different variations of the loop parts (control 70)"
                  onPress={() => engine.sendControlChange(state.loops.channel, 70, 127, true)}
                />
              </>
            )}
          </Section>
            </>
          )}

          <Section title={`${partName}: how it moves`}>
            <Note>
              Filter movement on this part's channel. To teach a synth which control to move: put it in MIDI learn, touch the control, then press the test sweep button. Press Stop first so only the sweep is sent.
            </Note>
            {state.wanderers.map((w, i) => (onThisPart(w.channel) ? renderWanderer(w, i) : null))}
            {!state.wanderers.some((w) => onThisPart(w.channel)) && (
              <Note>No filter movement is set for this part's channel. Filter movements are matched to a part by their MIDI channel.</Note>
            )}
            {state.wanderers.some((w) => !anyPartChannel(w.channel)) && (
              <Note>These filter movements are on a channel no part uses:</Note>
            )}
            {state.wanderers.map((w, i) => (!anyPartChannel(w.channel) ? renderWanderer(w, i) : null))}
          </Section>
          <Section title={`${partName}: level and fade`}>
            <Note>
              The level always sets this part's volume in the built-in sound. It is also sent to the other app as a volume control when "Send levels to the apps" is on, on the Setup tab. Fades apply when you switch this part on or off and when you press Play.
            </Note>
            <Stepper
              label={`${partName} level`}
              value={state.mixer[part]}
              onChange={(v) => patch({ mixer: { ...state.mixer, [part]: v } })}
              min={0}
              max={127}
              step={5}
              bigStep={10}
              format={levelText}
              hint="Swipe up or down to change the level. Sent as you change it, when levels are switched on."
            />
            {part === 'bass' && (
              <>
                <Stepper label="Bass drone fade in" value={state.fade.droneIn} onChange={(v) => patchFade({ droneIn: v })} min={0} max={300} step={5} bigStep={50} format={fadeText} />
                <Stepper label="Bass drone fade out" value={state.fade.droneOut} onChange={(v) => patchFade({ droneOut: v })} min={0} max={300} step={5} bigStep={50} format={fadeText} />
              </>
            )}
            {part === 'pad' && (
              <>
                <Stepper label="Pad fade in" value={state.fade.padIn} onChange={(v) => patchFade({ padIn: v })} min={0} max={300} step={5} bigStep={50} format={fadeText} />
                <Stepper label="Pad fade out" value={state.fade.padOut} onChange={(v) => patchFade({ padOut: v })} min={0} max={300} step={5} bigStep={50} format={fadeText} />
              </>
            )}
            {part === 'pad' && (
              <Stepper
                label="Chord changes start early"
                value={state.chordLead}
                onChange={(v) => patch({ chordLead: v })}
                min={0}
                max={1000}
                step={10}
                bigStep={100}
                format={(v) => (v === 0 ? 'exactly on the bar line' : `${v} milliseconds before the bar line`)}
                hint="The chord pad starts each new chord this long before the bar line, so a slowly swelling sound is at full strength on the beat. The bass has its own setting. Zero is exactly on the bar line."
              />
            )}
            {part === 'bass' && (
              <Stepper
                label="Bass chord changes start early"
                value={state.bassLead}
                onChange={(v) => patch({ bassLead: v })}
                min={0}
                max={1000}
                step={10}
                bigStep={100}
                format={(v) => (v === 0 ? 'exactly on the bar line' : `${v} milliseconds before the bar line`)}
                hint="A bass drone that follows the chords starts each new chord this long before the bar line. Only a held bass; a rhythmic bass stays on the beat. The chord pad has its own setting. Zero is exactly on the bar line."
              />
            )}
            {part === 'drums' && (
              <>
                <Toggle
                  label="Drums start at full volume"
                  value={state.fade.drumsHard}
                  onChange={(v) => patchFade({ drumsHard: v })}
                  hint="On: the drums hit at full strength when you press Play and when a scene brings a drum in, for a strong downbeat. The fade in below is then only for switching a drum on by hand"
                />
                <Stepper label="Drums fade in" value={state.fade.drumIn} onChange={(v) => patchFade({ drumIn: v })} min={0} max={300} step={5} bigStep={50} format={fadeText} />
                <Stepper label="Drums fade out" value={state.fade.drumOut} onChange={(v) => patchFade({ drumOut: v })} min={0} max={300} step={5} bigStep={50} format={fadeText} />
              </>
            )}
            {(part === 'dancer' || part === 'loops' || part === 'keys') && (
              <Note>This part has no fade of its own: switching it on or off is immediate.</Note>
            )}
          </Section>


          {part !== 'loops' && renderPlugin(part)}

          {part !== 'loops' && (
            <Section title={`${partName}: internal synth`}>
              <Note>MidiBed's own built-in sound for this part: its voice and the Ugly FX.</Note>
          {part === 'bass' && (
            <>
              <Section inner title="Bass drone: built-in bass voice">
                <Note>
                  A bass synth inside MidiBed, in the style of the Moog Taurus and the Cherry Audio Lowdown. Switch it on and the bass drone plays this sound through MidiBed's own audio, with no other app to start. Filter movement on the bass channel moves its cutoff and resonance. It needs the built-in test sound switched on, on the Setup tab.
                </Note>
                <Toggle label="Use the built-in bass voice" value={state.bassVoice.enabled} onChange={(v) => patch({ bassVoice: { ...state.bassVoice, enabled: v } })} />
                <Toggle
                  label="Built-in sound plays only the bass voice"
                  value={state.bassVoice.exclusive}
                  onChange={(v) => patch({ bassVoice: { ...state.bassVoice, exclusive: v } })}
                  hint="Silences the built-in pad, drums and other channels, so only the bass drone is heard from MidiBed's own sound. Use it when other apps play the rest."
                />
                <Stepper
                  label="Bass voice preset"
                  value={state.bassVoice.preset}
                  onChange={(v) => patch({ bassVoice: applyBassPreset(state.bassVoice, v) })}
                  min={0}
                  max={BASS_PRESETS.length - 1}
                  format={(v) => BASS_PRESETS[v].name}
                  hint="Sets every bass voice setting at once. Changing any setting yourself makes it Custom."
                />
              </Section>
              {(
                [
                  ['oscillators', 'Bass voice: oscillators'],
                  ['filter', 'Bass voice: filter'],
                  ['envelopes', 'Bass voice: envelopes'],
                  ['movement', 'Bass voice: movement and output'],
                ] as const
              ).map(([group, title]) => (
                <Section inner key={group} title={title}>
                  {BASS_PARAMS.filter((d) => d.group === group).map((d: BassParamDef) =>
                    d.unit === 'toggle' ? (
                      <Toggle
                        key={d.key}
                        label={d.label}
                        value={state.bassVoice.v[d.key] >= 1}
                        onChange={(v) => patch({ bassVoice: setBassParam(state.bassVoice, d.key, v ? 1 : 0) })}
                        hint={d.hint}
                      />
                    ) : (
                      <Stepper
                        key={d.key}
                        label={d.label}
                        value={state.bassVoice.v[d.key]}
                        onChange={(v) => patch({ bassVoice: setBassParam(state.bassVoice, d.key, v) })}
                        min={d.min}
                        max={d.max}
                        step={d.step}
                        bigStep={d.bigStep}
                        format={(v) => paramText(d, v)}
                        hint={d.hint}
                      />
                    ),
                  )}
                </Section>
              ))}
            </>
          )}
            {part === 'pad' && (
              <Section inner title="Chord pad: sound shape">
                <Note>
                  Gentle ways to give the built-in pad depth and slow movement. Everything here is subtle: a softer or purer wave, a slow breathing in the tuning, and an optional slow flange. Pick a preset or shape it yourself.
                </Note>
                <Stepper
                  label="Pad sound preset"
                  value={state.padVoice.preset}
                  onChange={(v) => patch({ padVoice: applyPadPreset(state.padVoice, v) })}
                  min={0}
                  max={PAD_PRESETS.length - 1}
                  format={(v) => PAD_PRESETS[v].name}
                  hint="Sets every pad sound setting at once. Changing any setting yourself makes it Custom. Classic is the pad as it always was"
                />
                <Stepper label="Pad wave" value={state.padVoice.wave} onChange={(v) => patch({ padVoice: setPadVoice(state.padVoice, { wave: v }) })} min={0} max={100} step={5} format={(v) => (v === 0 ? 'sawtooth, as before' : v === 50 ? 'soft triangle' : v === 100 ? 'pure sine' : `${v} percent of the way from sawtooth to sine`)} hint="Higher is softer and rounder; the level stays the same" />
                <Stepper label="Pad detune" value={state.padVoice.detune} onChange={(v) => patch({ padVoice: setPadVoice(state.padVoice, { detune: v }) })} min={0} max={40} step={1} format={(v) => `${v} cents apart`} hint="How far apart the pad's two oscillators are tuned: more is wider and slower to beat" />
                <Stepper label="Pad drift" value={state.padVoice.drift} onChange={(v) => patch({ padVoice: setPadVoice(state.padVoice, { drift: v }) })} min={0} max={100} step={5} format={(v) => (v === 0 ? 'off' : `${v} percent`)} hint="The detune slowly breathes in and out, about every nine seconds, for gentle movement" />
                <Stepper label="Pad swell in" value={state.padVoice.fadeIn} onChange={(v) => patch({ padVoice: { ...state.padVoice, fadeIn: v } })} min={50} max={3000} step={50} bigStep={250} format={(v) => `${v} milliseconds`} hint="How slowly a new chord swells in: the time to reach about two thirds of full strength. Lower is faster and nearer the beat. The original is 900." />
                <Stepper label="Pad die away" value={state.padVoice.fadeOut} onChange={(v) => patch({ padVoice: { ...state.padVoice, fadeOut: v } })} min={50} max={4000} step={50} bigStep={250} format={(v) => `${v} milliseconds`} hint="How slowly a chord that has ended dies away. Shorter is a cleaner change. The original is 1600." />
                <Stepper label="Pad flange" value={state.padVoice.flange} onChange={(v) => patch({ padVoice: setPadVoice(state.padVoice, { flange: v }) })} min={0} max={100} step={5} format={(v) => (v === 0 ? 'off' : `${v} percent mixed in`)} hint="A slow whoosh of movement. Keep it low for depth" />
                {state.padVoice.flange > 0 && (
                  <>
                    <Stepper label="Pad flange speed" value={state.padVoice.flangeRate} onChange={(v) => patch({ padVoice: setPadVoice(state.padVoice, { flangeRate: v }) })} min={1} max={60} step={1} format={(v) => `${(v / 10).toFixed(1)} hertz`} />
                    <Stepper label="Pad flange width" value={state.padVoice.flangeDepth} onChange={(v) => patch({ padVoice: setPadVoice(state.padVoice, { flangeDepth: v }) })} min={0} max={100} step={5} format={(v) => `${v} percent`} />
                    <Stepper label="Pad flange feedback" value={state.padVoice.flangeFeedback} onChange={(v) => patch({ padVoice: setPadVoice(state.padVoice, { flangeFeedback: v }) })} min={0} max={75} step={5} format={(v) => `${v} percent`} hint="More makes a stronger, more metallic whoosh" />
                  </>
                )}
              </Section>
            )}
            {part === 'keys' && (
              <Section inner title="Keys: electric piano sound">
                <Note>
                  The built-in electric piano. Pick a preset, or shape it: the type, how bright, the tremolo, how long notes ring and how much hard playing bites. If it sounds too sharp, lower the tone and the velocity response.
                </Note>
                <Stepper
                  label="Electric piano preset"
                  value={state.keysVoice.preset}
                  onChange={(v) => patch({ keysVoice: applyKeysPreset(state.keysVoice, v) })}
                  min={0}
                  max={KEYS_PRESETS.length - 1}
                  format={(v) => KEYS_PRESETS[v].name}
                  hint="Sets every electric piano setting at once. Changing any setting yourself makes it Custom"
                />
                <Stepper label="Electric piano type" value={state.keysVoice.type} onChange={(v) => patch({ keysVoice: setKeysVoice(state.keysVoice, { type: v }) })} min={0} max={KEYS_TYPE_NAMES.length - 1} format={(v) => KEYS_TYPE_NAMES[v]} hint="Rhodes is round with a tine ping. Wurlitzer is reedy and barks. Mellow is soft and slow. Vibes and bells are glassy" />
                <Stepper label="Tone" value={state.keysVoice.tone} onChange={(v) => patch({ keysVoice: setKeysVoice(state.keysVoice, { tone: v }) })} min={0} max={100} step={5} format={(v) => `${v} percent bright`} hint="Lower is rounder and softer" />
                <Stepper label="Velocity response" value={state.keysVoice.velSens} onChange={(v) => patch({ keysVoice: setKeysVoice(state.keysVoice, { velSens: v }) })} min={0} max={100} step={5} format={(v) => (v === 0 ? 'none, every note the same' : `${v} percent`)} hint="How much playing harder makes notes louder and sharper. Lower keeps the sound even and less strident" />
                <Stepper label="Tremolo depth" value={state.keysVoice.tremolo} onChange={(v) => patch({ keysVoice: setKeysVoice(state.keysVoice, { tremolo: v }) })} min={0} max={100} step={5} format={(v) => (v === 0 ? 'off' : `${v} percent`)} />
                <Stepper label="Tremolo speed" value={state.keysVoice.tremRate} onChange={(v) => patch({ keysVoice: setKeysVoice(state.keysVoice, { tremRate: v }) })} min={10} max={100} step={5} format={(v) => `${(v / 10).toFixed(1)} hertz`} />
                <Stepper label="Notes ring for" value={state.keysVoice.decay} onChange={(v) => patch({ keysVoice: setKeysVoice(state.keysVoice, { decay: v }) })} min={30} max={300} step={10} bigStep={50} format={(v) => `${v} percent of normal`} />
                <Stepper label="Soft start" value={state.keysVoice.attack} onChange={(v) => patch({ keysVoice: setKeysVoice(state.keysVoice, { attack: v }) })} min={0} max={150} step={2} bigStep={10} format={(v) => (v === 0 ? 'instant' : `${v} milliseconds`)} />
                <Stepper label="Release" value={state.keysVoice.release} onChange={(v) => patch({ keysVoice: setKeysVoice(state.keysVoice, { release: v }) })} min={20} max={1000} step={10} bigStep={100} format={(v) => `${v} milliseconds`} hint="How quickly a note dies away after its key is let go" />
              </Section>
            )}
            {(part === 'pad' || part === 'keys') && renderFM(part)}
            <Section inner title={`${partName}: Ugly FX`}>
              <Stepper
                label={`${partName} pan`}
                value={state.fx[part as FxPart].pan}
                onChange={(v) => patchFxPart(part as FxPart, { pan: v })}
                min={-100}
                max={100}
                step={10}
                bigStep={50}
                format={panText}
                hint="Where this part sits left to right in the built-in sound"
              />
              <Stepper
                label={`${partName} reverb`}
                value={state.fx[part as FxPart].reverb}
                onChange={(v) => patchFxPart(part as FxPart, { reverb: v })}
                min={0}
                max={100}
                step={5}
                bigStep={20}
                format={fxPercent}
                hint="How much of this part goes into the shared reverb"
              />
              <Stepper
                label={`${partName} delay`}
                value={state.fx[part as FxPart].delay}
                onChange={(v) => patchFxPart(part as FxPart, { delay: v })}
                min={0}
                max={100}
                step={5}
                bigStep={20}
                format={fxPercent}
                hint="How much of this part goes into the shared delay"
              />
              <Stepper
                label={`${partName} chorus`}
                value={state.fx[part as FxPart].chorus}
                onChange={(v) => patchFxPart(part as FxPart, { chorus: v })}
                min={0}
                max={100}
                step={5}
                bigStep={20}
                format={fxPercent}
                hint="Thickens and widens this part"
              />
            </Section>

            </Section>
          )}

          <Section title={`${partName}: external synth`}>
            <Note>Everything that sends this part to another app: which app, its MIDI port, its sounds, and a test note.</Note>
            {partRole && (
              <View style={styles.group}>
                <Stepper
                  label={`${partName} app`}
                  value={profileIndex(state.profiles[partRole])}
                  onChange={(v) => patchProfile(partRole, allProfiles()[v].id)}
                  min={0}
                  max={allProfiles().length - 1}
                  format={(v) => allProfiles()[v].name}
                  hint="Which app this part is sent to. It then shows real names and keeps that app's own sound favorites. Add apps that are not listed on the Setup tab."
                />
                <Note>{partProfile.about}</Note>
              </View>
            )}
            {part !== 'loops' && (
              <Toggle
                label={`${partName} has its own MIDI port`}
                value={state.ports[part]}
                onChange={(v) => patch({ ports: { ...state.ports, [part]: v } })}
                hint={`Makes a source called MidiBed ${part === 'bass' ? 'Bass' : part === 'pad' ? 'Pad' : part === 'dancer' ? 'Dancer' : part === 'keys' ? 'Keys' : 'Drums'}. The app you point at it hears only this part and can stay on Omni. In that app, choose this source and switch MidiBed off.`}
              />
            )}
            {part === 'loops' && (
              <Toggle
                label="Loops use their own MIDI port"
                value={state.loops.ownPort}
                onChange={(v) => patchLoops({ ownPort: v })}
                hint="Makes a second MIDI source called MidiBed Loops. The loop choice, loop start and stop, and the MIDI clock go only there, so program changes meant for your other sounds cannot change the loops. Then in the loops app, choose MidiBed Loops as its input and switch MidiBed off"
              />
            )}
            {part === 'bass' && (
              <ActionButton flick label="Play bass drone test note" hint="Plays the key note for a moment on the bass drone channel, to check routing" onPress={() => engine.sendNote(state.drone.channel, keyRoot(state), state.drone.velocity, 1500)} />
            )}
            {part === 'pad' && (
              <ActionButton flick label="Play pad test chord" hint="Plays the first chord of the pad for a moment, to check routing" onPress={() => padChords(state)[0]?.forEach((n) => engine.sendNote(state.pad.channel, n, state.pad.velocity, 1500))} />
            )}
            {part === 'keys' && (
              <ActionButton flick label="Play keys test chord" hint="Plays the first chord of the keys for a moment, to check routing" onPress={() => keysChords(state)[0]?.forEach((n) => engine.sendNote(state.keys.channel, n, state.keys.velocity, 1500))} />
            )}
            {part === 'dancer' && (
              <ActionButton flick label="Play MidiDancer test note" hint="Plays one note for a moment on the MidiDancer channel, to check routing" onPress={() => engine.sendNote(state.dancer.channel, state.dancer.register, state.dancer.velocity, 1000)} />
            )}
            {part === 'bass' && droneProfile.mono && (state.drone.octave || state.drone.fifth) && (
              <ActionButton
                label="Bass drone app plays one note: use a single bass note"
                hint="Turns off the octave and the fifth"
                onPress={() => patchDrone({ octave: false, fifth: false })}
              />
            )}
            {part === 'loops' && loopsProfile.loopControls &&
              (state.loops.startCC !== loopsProfile.loopControls.startCC || state.loops.stopCC !== loopsProfile.loopControls.stopCC) && (
                <ActionButton
                  label={`Use ${loopsProfile.name} loop controls, start CC ${loopsProfile.loopControls.startCC}, stop CC ${loopsProfile.loopControls.stopCC}`}
                  onPress={() => patchLoops({ startCC: loopsProfile.loopControls?.startCC ?? 0, stopCC: loopsProfile.loopControls?.stopCC ?? 0 })}
                />
              )}
          {soundSlot !== undefined && (
            <Section inner title={`${partName}: sound`}>
              <Note>
                Sends Bank Select and Program Change to this part's channel so you can step through sounds from here. The receiving app must be set to respond to program changes.
              </Note>
              {renderSlot(state.sounds[soundSlot], soundSlot)}
            </Section>
          )}
          {part === 'keys' && (
            <Section inner title="Keys: about the built-in sound">
              <Note>
                The built-in sound is an electric piano (Rhodes style) with a soft tremolo. To use another app's electric piano or keyboard instead, switch off Play in the built-in sound under where it goes, and point that app at this channel.
              </Note>
            </Section>
          )}
          {part === 'dancer' && (
            <Section inner title="MidiDancer: about the sound">
              <Note>
                MidiDancer plays whatever sound its channel has in the other app. Choose the sound there, for example a ThumbJam slot on this channel.
              </Note>
            </Section>
          )}
          {part === 'loops' && (
            <Section inner title="Loops: sound">
              <Note>The loop choice (program, bank, favorites) is under what it plays, above.</Note>
            </Section>
          )}

          </Section>

            </>
          )}
            </>
          )}
          {tab === 'player' && (
            <>
          <Section title="Loop library">
            <Note>
              {`${loopLib.length} ${loopLib.length === 1 ? 'loop' : 'loops'} in the library. Loops are copied into MidiBed's own storage and play in time with the bed.`}
            </Note>
            <ActionButton
              label="Add loops from a folder"
              hint="Choose a folder in the Files app. Open picks the folder you are looking at, not the files you tapped. MidiBed tells you what it found and asks before it copies anything"
              onPress={importLoopFolder}
            />
            <ActionButton
              label="Add loops from the MidiBed Add loops folder"
              hint="No picker. In the Files app, open On My iPhone, then MidiBed, then Add loops, and paste your loop folders there. Then use this button"
              onPress={scanAddLoopsFolder}
            />
            {importNote !== '' && (
              <View accessible accessibilityLabel="Loop import" accessibilityValue={{ text: importNote }}>
                <Text style={styles.note}>{importNote}</Text>
              </View>
            )}
            {unmeasuredLoops > 0 && (
              <ActionButton
                label={`Measure the loudness and timing of ${unmeasuredLoops} loops`}
                hint="Measures loops added earlier, so they come in at the level of the rest of the bed and their hits land on the beat"
                onPress={measureLibrary}
              />
            )}
            {dupePlan.remove.length > 0 && (
              <ActionButton
                label={`Remove ${dupePlan.remove.length} duplicate loops`}
                hint="These loops are copies of other loops in the library. The copies are deleted and anything that used one uses the loop kept"
                onPress={removeDuplicateLoops}
              />
            )}
            {loopLib.length > 0 && <ActionButton label="Clear the loop library" onPress={clearLoopLibrary} />}
            <Toggle
              label="Fix each loop's timing automatically"
              value={state.loopAutoNudge}
              onChange={(v) => patch({ loopAutoNudge: v })}
              hint="Many loops were played live and sit a little early or late. For the loops I measured, MidiBed moves them so their hits land on the beat. Each lane also has its own nudge"
            />
            <Stepper
              label="Loop player level"
              value={state.loopMaster}
              onChange={(v) => patch({ loopMaster: v })}
              min={0}
              max={150}
              step={5}
              bigStep={10}
              format={(v) => `${v} percent`}
              hint="All four lanes at once. Loops are brought to the level of the rest of the bed when they are added, so 100 percent sits with the synth drums"
            />
          </Section>

          <Section title="Find loops">
            <Stepper
              label="Tempo filter"
              value={loopNear}
              onChange={(v) => setLoopNear(Math.max(0, Math.min(NEAR_NAMES.length - 1, v)))}
              min={0}
              max={NEAR_NAMES.length - 1}
              format={(v) => NEAR_NAMES[v]}
              hint="Only loops whose own tempo is close to the journey tempo. Loops with no tempo in their name are left out while this is on"
            />
            <Stepper
              label="Instrument"
              value={Math.max(0, instruments.indexOf(loopInstrument) + 1)}
              onChange={(v) => setLoopInstrument(v <= 0 ? '' : instruments[Math.min(instruments.length, v) - 1] ?? '')}
              min={0}
              max={instruments.length}
              format={(v) => (v === 0 ? 'Any instrument' : `${instruments[v - 1]}, ${loopLib.filter((l) => instrumentOf(l.name, l.folder) === instruments[v - 1]).length} loops`)}
              hint="Only loops of this instrument, worked out from their names. Swipe up or down to choose, so you do not need to type"
            />
            <Stepper
              label="Kind of sound"
              value={loopKind}
              onChange={(v) => setLoopKind(Math.max(0, Math.min(KIND_NAMES.length - 1, v)))}
              min={0}
              max={KIND_NAMES.length - 1}
              format={(v) => KIND_NAMES[v]}
              hint="Rhythm loops have a tempo. Beds are long slow textures such as rain stick or ocean drum; they play at their own speed and are never stretched to the tempo. Hits and effects are short one-shots. Suited to the lane shows rhythm loops in lanes 1 to 4 and beds in the ambience lane"
            />
            <View accessible={false} style={styles.nameBox}>
              <Text style={styles.note} accessibilityElementsHidden importantForAccessibility="no">Name contains</Text>
              <TextInput
                style={styles.nameInput}
                value={loopText}
                onChangeText={setLoopText}
                accessibilityLabel="Loop name contains"
                accessibilityHint={state.readHints ? "Type words such as conga or shaker. Every word must appear in the loop's name or folder" : undefined}
                autoCorrect={false}
                autoCapitalize="none"
                placeholderTextColor={colors.dim}
                onBlur={() => {
                  engine.reclaimKeys();
                  refreshSoon();
                }}
              />
            </View>
            <View accessible accessibilityLabel="Loops that match" accessibilityValue={{ text: `${filterLoops(loopLib, { folder: '', near: loopNear, bpm: state.bpm, text: loopText, instrument: loopInstrument, kind: kindFor(null) }).length} of ${loopLib.length}` }}>
              <Text style={styles.note}>{`${filterLoops(loopLib, { folder: '', near: loopNear, bpm: state.bpm, text: loopText, instrument: loopInstrument, kind: kindFor(null) }).length} of ${loopLib.length} loops match`}</Text>
            </View>
          </Section>

          {(() => {
            const hearList = filterLoops(loopLib, { folder: '', near: loopNear, bpm: state.bpm, text: loopText, instrument: loopInstrument, kind: kindFor(null) });
            const pool = poolSel > 0 ? pools[poolSel - 1] : undefined;
            const poolLoops = pool ? pool.loops.map((id) => loopLib.find((l) => l.id === id)).filter((l): l is LibraryLoop => !!l) : [];
            const addToPool = (ids: string[]) => {
              if (!pool) {
                AccessibilityInfo.announceForAccessibility('Choose or make a pool first');
                return;
              }
              const fresh = ids.filter((id) => !pool.loops.includes(id)).length;
              updatePools((ps) => addLoopsToPool(ps, pool.id, ids));
              AccessibilityInfo.announceForAccessibility(fresh === 0 ? `Already in ${pool.name}` : `Added ${fresh} ${fresh === 1 ? 'loop' : 'loops'} to ${pool.name}`);
            };
            const pos = Math.min(hearIdx, hearList.length);
            const heard = pos > 0 ? hearList[pos - 1] : undefined;
            return (
              <>
              <Section title="Hear a loop">
                <Note>
                  Listen to a loop on its own, at its own speed and tempo, without putting it in a lane. It goes through the loops that pass the filters above. Swipe up or down on the stepper to move to the next loop; if one is playing, the next one starts at once. Then swipe up on Hear the loop to start it and down to stop.
                </Note>
                <Stepper
                  label="Loop to hear"
                  value={pos}
                  onChange={(v) => {
                    const n = Math.max(0, Math.min(hearList.length, v));
                    setHearIdx(n);
                    if (hearing && n > 0) hearLoop(hearList[n - 1]);
                    else if (hearing) stopHearing();
                  }}
                  min={0}
                  max={hearList.length}
                  format={(v) => (v === 0 ? 'none chosen' : `${hearList[v - 1].name}, ${hearList[v - 1].folder}${hearList[v - 1].bpm ? `, ${hearList[v - 1].bpm} BPM` : ''}, ${hearList[v - 1].seconds.toFixed(1)} seconds, ${v} of ${hearList.length}`)}
                />
                <Toggle
                  label="Hear the loop"
                  value={hearing !== null}
                  onChange={(v) => {
                    if (!v) stopHearing();
                    else if (heard) hearLoop(heard);
                    else AccessibilityInfo.announceForAccessibility('Choose a loop first');
                  }}
                  hint="Swipe up to play the chosen loop over and over, down to stop. It plays whether or not MidiBed is playing"
                />
                <ActionButton
                  label={pool ? `Add this loop to ${pool.name}` : 'Add this loop to a pool'}
                  hint="Choose the pool in the Pools section below. The loop stays where it is in the library"
                  onPress={() => (heard ? addToPool([heard.id]) : AccessibilityInfo.announceForAccessibility('Choose a loop first'))}
                />
              </Section>
              <Section title="Pools">
                <Note>
                  A pool is a named list of loops. Give a lane a pool instead of a single loop and it plays the pool's loops in turn, changing on a bar line when a scene starts and, if you like, every few bars. Pools are shared by every journey.
                </Note>
                <Stepper
                  label="Pool"
                  value={Math.min(poolSel, pools.length)}
                  onChange={(v) => setPoolSel(Math.max(0, Math.min(pools.length, v)))}
                  min={0}
                  max={pools.length}
                  format={(v) => (v === 0 ? 'none chosen' : `${pools[v - 1].name}, ${pools[v - 1].loops.length} ${pools[v - 1].loops.length === 1 ? 'loop' : 'loops'}`)}
                  hint="Which pool you are working on"
                />
                <ActionButton
                  label="Make a new pool"
                  onPress={() => {
                    const made = newPool(pools);
                    updatePools(() => made);
                    setPoolSel(made.length);
                    AccessibilityInfo.announceForAccessibility(`Made ${made[made.length - 1].name}`);
                  }}
                />
                {pool && (
                  <>
                    <View accessible={false} style={styles.nameBox}>
                      <Text style={styles.note} accessibilityElementsHidden importantForAccessibility="no">Pool name</Text>
                      <TextInput
                        style={styles.nameInput}
                        value={pool.name}
                        onChangeText={(t) => updatePools((ps) => renamePool(ps, pool.id, t))}
                        accessibilityLabel="Pool name"
                        autoCorrect={false}
                        placeholderTextColor={colors.dim}
                        onBlur={() => {
                  engine.reclaimKeys();
                  refreshSoon();
                }}
                      />
                    </View>
                    <ActionButton
                      label={`Add all ${hearList.length} loops shown to ${pool.name}`}
                      hint="Adds every loop that passes the filters above, so filter first, for example to one instrument"
                      onPress={() => addToPool(hearList.map((l) => l.id))}
                    />
                    <Stepper
                      label={`Loop in ${pool.name}`}
                      value={Math.min(poolLoops.length, Math.max(poolLoops.length > 0 ? 1 : 0, poolHear))}
                      onChange={(v) => {
                        const n = Math.max(poolLoops.length > 0 ? 1 : 0, Math.min(poolLoops.length, v));
                        setPoolHear(n);
                        if (hearing && n > 0) hearLoop(poolLoops[n - 1]);
                      }}
                      min={poolLoops.length > 0 ? 1 : 0}
                      max={poolLoops.length}
                      format={(v) => (v === 0 ? 'the pool is empty' : `${poolLoops[v - 1].name}, ${poolLoops[v - 1].folder}, ${v} of ${poolLoops.length}`)}
                      hint="Goes through the loops in the pool. If a loop is playing under Hear the loop, the next one starts"
                    />
                    <ActionButton
                      flick
                      label="Hear the loop in the pool"
                      onPress={() => {
                        const l = poolLoops[Math.max(1, poolHear) - 1];
                        if (l) hearLoop(l);
                      }}
                    />
                    <ActionButton
                      label="Take that loop out of the pool"
                      onPress={() => {
                        const l = poolLoops[Math.max(1, poolHear) - 1];
                        if (!l) return;
                        updatePools((ps) => removeLoopFromPool(ps, pool.id, l.id));
                        setPoolHear((h) => Math.max(1, h - 1));
                        AccessibilityInfo.announceForAccessibility(`Took ${l.name} out of ${pool.name}`);
                      }}
                    />
                    <ActionButton
                      label={`Delete ${pool.name}`}
                      onPress={() =>
                        Alert.alert('Delete pool', `Delete ${pool.name}? The loops stay in the library. Lanes using it go back to their own loop.`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: () => {
                              updatePools((ps) => deletePool(ps, pool.id));
                              setState((st) => ({ ...st, lanes: st.lanes.map((l) => (l.pool === pool.id ? { ...l, pool: '' } : l)) }));
                              setPoolSel(0);
                            },
                          },
                        ])
                      }
                    />
                  </>
                )}
              </Section>
            </>
            );
          })()}

          {Array.from({ length: LANE_COUNT }, (_, i) => {
            const lane = state.lanes[i];
            const browseIdx = Math.min(laneBrowse[i] ?? 0, loopFolders.length);
            const current = loopLib.find((l) => l.id === lane.loop);
            let inFolder = filterLoops(loopLib, { folder: browseIdx === 0 ? '' : loopFolders[browseIdx - 1], near: loopNear, bpm: state.bpm, text: loopText, instrument: loopInstrument, kind: kindFor(i) });
            // The loop already in the lane stays in the list even if the filter would hide it.
            if (current && !inFolder.some((l) => l.id === current.id)) inFolder = [current, ...inFolder];
            const loopIdx = Math.max(0, inFolder.findIndex((l) => l.id === lane.loop) + 1);
            const amb = i === AMBIENCE_LANE;
            const lname = amb ? "Ambience lane" : `Lane ${i + 1}`;
            return (
              <Section key={`lane${i}`} title={lname} id={amb ? 'Ambience lane' : `Loop lane ${i + 1}`}>
                {amb && (
                  <Note>
                    For beds like the ocean drum loops. It plays at the file's natural speed whatever the tempo, fades in slowly when it starts and out slowly when it stops, and keeps going when the scene changes if the next scene has the same file on. Pick seamless loops.
                  </Note>
                )}
                <Toggle
                  label={`${lname} plays`}
                  value={lane.on}
                  onChange={(v) => patchLane(i, { on: v })}
                  hint="Starts or stops on the next bar line. Saved with the scene"
                />
                <Stepper
                  label={`${lname} folder`}
                  value={browseIdx}
                  onChange={(v) => setLaneBrowse((b) => b.map((x, k) => (k === i ? Math.max(0, Math.min(loopFolders.length, v)) : x)))}
                  min={0}
                  max={loopFolders.length}
                  format={(v) => (v === 0 ? 'All folders' : loopFolders[v - 1] ?? '')}
                  hint="Which folder's loops the loop stepper below goes through. All folders mixes them. The tempo and name filters at the top narrow it further"
                />
                <Stepper
                  label={`${lname} loop`}
                  value={loopIdx}
                  onChange={(v) => {
                    const n = Math.max(0, Math.min(inFolder.length, v));
                    patchLane(i, { loop: n === 0 ? '' : inFolder[n - 1].id });
                  }}
                  min={0}
                  max={inFolder.length}
                  format={(v) => (v === 0 ? 'empty' : `${inFolder[v - 1].name}, ${inFolder[v - 1].bars} ${inFolder[v - 1].bars === 1 ? 'bar' : 'bars'}${inFolder[v - 1].bpm ? `, ${inFolder[v - 1].bpm} BPM` : ''}`)}
                  hint="Which loop is in this lane. It goes through the loops that pass the filters"
                />
                {!amb && pools.length > 0 && (
                  <>
                    <Stepper
                      label={`${lname} pool`}
                      value={Math.max(0, pools.findIndex((p) => p.id === lane.pool) + 1)}
                      onChange={(v) => patchLane(i, { pool: v <= 0 ? '' : pools[Math.min(pools.length, v) - 1].id })}
                      min={0}
                      max={pools.length}
                      format={(v) => (v === 0 ? 'none, it plays its own loop' : `${pools[v - 1].name}, ${pools[v - 1].loops.length} ${pools[v - 1].loops.length === 1 ? 'loop' : 'loops'}`)}
                      hint="With a pool the lane plays the pool's loops in turn instead of the loop above. A pool with only one loop plays that loop"
                    />
                    {lane.pool !== '' && (
                      <>
                        <Stepper
                          label={`${lname} pool order`}
                          value={lane.poolMode}
                          onChange={(v) => patchLane(i, { poolMode: v })}
                          min={0}
                          max={POOL_MODE_NAMES.length - 1}
                          format={(v) => POOL_MODE_NAMES[v]}
                        />
                        <Stepper
                          label={`${lname} pool changes`}
                          value={Math.max(0, POOL_EVERY_CHOICES.indexOf(lane.poolEvery))}
                          onChange={(v) => patchLane(i, { poolEvery: POOL_EVERY_CHOICES[Math.max(0, Math.min(POOL_EVERY_CHOICES.length - 1, v))] })}
                          min={0}
                          max={POOL_EVERY_CHOICES.length - 1}
                          format={(v) => (POOL_EVERY_CHOICES[v] === 0 ? 'when a scene starts' : `every ${POOL_EVERY_CHOICES[v]} bars, and when a scene starts`)}
                          hint="The loop changes on a bar line, where the loop would start over anyway"
                        />
                      </>
                    )}
                  </>
                )}
                {!amb && <Stepper
                  label={`${lname} length`}
                  value={Math.max(0, BAR_CHOICES.indexOf(lane.bars))}
                  onChange={(v) => patchLane(i, { bars: BAR_CHOICES[Math.max(0, Math.min(BAR_CHOICES.length - 1, v))] })}
                  min={0}
                  max={BAR_CHOICES.length - 1}
                  format={(v) => {
                    const c = BAR_CHOICES[v];
                    if (c > 0) return `${c} ${c === 1 ? 'bar' : 'bars'}`;
                    if (!current) return c < 0 ? 'best fit' : 'as the file says';
                    if (c === 0) return `as the file says: ${current.bars} ${current.bars === 1 ? 'bar' : 'bars'}`;
                    const fit = bestFit(current, state.bpm, !lane.follow);
                    const pct = Math.round(Math.abs(fit.speed - 1) * 100);
                    return `best fit: ${fit.bars} ${fit.bars === 1 ? 'bar' : 'bars'}${fit.repeats > 1 ? `, ${fit.repeats} times` : ''}, ${pct === 0 ? 'no speed change' : `${pct} percent ${fit.speed > 1 ? 'faster' : 'slower'}${!lane.follow ? ', pitch kept' : ''}`}`;
                  }}
                  hint="Best fit picks the length, or half or double it, that needs the smallest speed change at this tempo. As the file says uses the length worked out from its name. Or choose the bars yourself"
                />}
                <Stepper
                  label={`${lname} breathing`}
                  value={lane.breathe}
                  onChange={(v) => patchLane(i, { breathe: v })}
                  min={0}
                  max={LANE_BREATHE_NAMES.length - 1}
                  format={(v) => LANE_BREATHE_NAMES[v]}
                  hint="Plays steadily, or rests by a rule. In a cycle it plays and rests by itself. With the drums plays only while the drums are playing; when the drums are out plays only while they are in an intro or a breakdown, so it fills the gap they leave. Changes land on bar lines"
                />
                {lane.breathe === 1 && (
                  <>
                    <Stepper label={`${lname} plays for`} value={lane.breatheOn} onChange={(v) => patchLane(i, { breatheOn: v })} min={1} max={64} bigStep={4} format={(v) => (v === 1 ? '1 bar' : `${v} bars`)} />
                    <Stepper label={`${lname} then rests for`} value={lane.breatheOff} onChange={(v) => patchLane(i, { breatheOff: v })} min={1} max={64} bigStep={4} format={(v) => (v === 1 ? '1 bar' : `${v} bars`)} />
                    <Stepper label={`${lname} chance of resting`} value={lane.breatheChance} onChange={(v) => patchLane(i, { breatheChance: v })} min={10} max={100} step={10} format={(v) => `${v} percent`} hint="When its playing turn ends, the chance that it really rests" />
                  </>
                )}
                {!amb && <Stepper
                  label={`${lname} timing nudge`}
                  value={lane.nudge ?? 0}
                  onChange={(v) => patchLane(i, { nudge: v })}
                  min={-NUDGE_RANGE}
                  max={NUDGE_RANGE}
                  bigStep={10}
                  format={(v) => (v === 0 ? 'none' : `${Math.abs(v)} milliseconds ${v > 0 ? 'later' : 'earlier'}`)}
                  hint="Moves every hit in this lane. Later if the loop sounds ahead of the drums, earlier if it drags. Added to the automatic correction, if that is on"
                />}
                {!amb && <Toggle
                  label={`${lname} pitch follows the tempo`}
                  value={lane.follow}
                  onChange={(v) => patchLane(i, { follow: v })}
                  hint="On: a plain speed change, so a slower tempo lowers the pitch. Off: the loop keeps its own pitch and is time-stretched to fit the tempo"
                />}
                {!amb && <Stepper
                  label={`${lname} pitch shift`}
                  value={lane.semis}
                  onChange={(v) => patchLane(i, { semis: v })}
                  min={-SEMI_RANGE}
                  max={SEMI_RANGE}
                  bigStep={5}
                  format={(v) => (v === 0 ? 'no shift' : `${v > 0 ? 'up' : 'down'} ${Math.abs(v)} ${Math.abs(v) === 1 ? 'semitone' : 'semitones'}`)}
                  hint="Whole semitones. The loop still fills its bars. It may take a moment to be ready after a change"
                />}
                <Stepper
                  label={`${lname} level`}
                  value={lane.level}
                  onChange={(v) => patchLane(i, { level: v })}
                  min={0}
                  max={150}
                  step={5}
                  format={(v) => `${v} percent`}
                />
                <Stepper
                  label={`${lname} balance`}
                  value={lane.pan}
                  onChange={(v) => patchLane(i, { pan: v })}
                  min={-100}
                  max={100}
                  step={10}
                  bigStep={50}
                  format={panText}
                />
              </Section>
            );
          })}

          <Section title="Loop player: Ugly FX">
            <Stepper
              label="Loop player balance"
              value={state.fx.loops.pan}
              onChange={(v) => patch({ fx: { ...state.fx, loops: { ...state.fx.loops, pan: v } } })}
              min={-100}
              max={100}
              step={10}
              bigStep={50}
              format={panText}
            />
            <Stepper
              label="Loop player reverb"
              value={state.fx.loops.reverb}
              onChange={(v) => patch({ fx: { ...state.fx, loops: { ...state.fx.loops, reverb: v } } })}
              min={0}
              max={100}
              step={5}
              bigStep={20}
              format={fxPercent}
              hint="How much of the loops goes into the shared reverb"
            />
            <Stepper
              label="Loop player delay"
              value={state.fx.loops.delay}
              onChange={(v) => patch({ fx: { ...state.fx, loops: { ...state.fx.loops, delay: v } } })}
              min={0}
              max={100}
              step={5}
              bigStep={20}
              format={fxPercent}
              hint="How much of the loops goes into the shared delay"
            />
          </Section>
            </>
          )}
          {tab === 'scene' && (
            <>
          <Section title="This scene">
            <Note>
              Everything here belongs to the scene you are working on, which is the scene selected at the top. The scene buttons at the top change what is playing and what you are editing together. The part settings (bass, pad, drums, MidiDancer) are saved per scene too.
            </Note>
            <Stepper label="Swing" value={state.swing} onChange={(v) => patch({ swing: v })} min={0} max={100} step={5} format={(v) => `${v} percent`} />
            <View accessible={false} style={styles.nameBox}>
              <Text style={styles.note} accessibilityElementsHidden importantForAccessibility="no">Scene name (optional)</Text>
              <TextInput
                style={styles.nameInput}
                value={state.sceneName}
                onChangeText={(v) => setState((s) => renameScene(s, v))}
                accessibilityLabel="Scene name, optional"
                accessibilityHint={state.readHints ? "Double tap to give this scene a name, or leave it empty" : undefined}
                maxLength={30}
                autoCorrect={false}
                placeholder={`Scene ${state.activeScene + 1}`}
                placeholderTextColor={colors.dim}
                onBlur={() => {
                  engine.reclaimKeys();
                  refreshSoon();
                }}
              />
            </View>
          </Section>

          <Section title="Harmony">
            <Note>
              The chord loop. The chord pad and the bass drone can follow it. Chords are built on the key note, in the mode you choose. The loop keeps time even if nothing is following it.
            </Note>
            <Stepper
              label="Key (root note)"
              value={state.drone.root}
              onChange={(v) => patchDrone({ root: v })}
              min={24}
              max={60}
              bigStep={12}
              format={noteName}
              hint="The key of this journey. A scene can move its home note away from it with Scene key change below."
            />
            <Stepper
              label="Scene key change"
              value={state.keyOffset}
              onChange={(v) => patch({ keyOffset: Math.max(-6, Math.min(5, v)) })}
              min={-6}
              max={5}
              format={(v) =>
                v === 0 ? 'none, home note is the key' : `${v > 0 ? 'up' : 'down'} ${Math.abs(v)} semitones, home note ${noteName(state.drone.root + v).replace(/-?\d+$/, '')}`
              }
              hint="Moves the home note for this scene only. The chords are rebuilt on it. It changes on the bar line when you switch scenes."
            />
            {(state.harmony.mode === 5 || state.harmony.mode === 0) && (
              <ActionButton
                label={state.harmony.mode === 5 ? 'Switch to the relative major, keep the chords' : 'Switch to the relative minor, keep the chords'}
                onPress={goRelative}
                hint="Moves the home note three semitones and changes the mode, and renumbers the chords so the same chords keep sounding"
              />
            )}
            {(() => {
              const options = presetsForMode(state.harmony.mode, state.harmony.preset);
              return (
                <Stepper
                  label="Progression preset"
                  value={Math.max(0, options.indexOf(state.harmony.preset))}
                  onChange={(v) => choosePreset(options[Math.max(0, Math.min(options.length - 1, v))])}
                  min={0}
                  max={options.length - 1}
                  format={(v) => PRESETS[options[v]]?.name ?? 'Custom'}
                  hint="Swipe to choose a chord pattern. Only progressions that suit the mode are listed. It follows the mode and the key."
                />
              );
            })()}
            <Stepper
              label="Mode"
              value={state.harmony.mode}
              onChange={(v) => patchHarmony({ mode: v })}
              min={0}
              max={MODE_NAMES.length - 1}
              format={(v) => MODE_NAMES[v]}
              hint="The scale the chords come from, built on the key note."
            />
            <Stepper label="Chords in loop" value={state.harmony.count} onChange={(v) => patchHarmony({ count: v, preset: 0 })} min={1} max={MAX_CHORDS} />
            {state.harmony.degrees.slice(0, state.harmony.count).map((d, i) => (
              <React.Fragment key={i}>
                <Stepper
                  label={`Chord ${i + 1} scale degree`}
                  value={d}
                  onChange={(v) => setDegree(i, v)}
                  min={1}
                  max={7}
                  format={(v) => `${v}, ${chordLabel(keyRoot(state), state.harmony.mode, v, 0, state.harmony.colors[i] ?? 0)}`}
                />
                <Stepper
                  label={`Chord ${i + 1} colour`}
                  value={state.harmony.colors[i] ?? 0}
                  onChange={(v) => setColor(i, v)}
                  min={0}
                  max={COLOR_NAMES.length - 1}
                  format={(v) => `${COLOR_NAMES[v]}, ${chordLabel(keyRoot(state), state.harmony.mode, d, 0, v)}`}
                  hint="Changes the third of this chord. Major or minor forces it, sus swaps it for a second or fourth. In E minor, degree 1 set to Major is E major, and degree 6 stays C major"
                />
              </React.Fragment>
            ))}
            <View accessible accessibilityLabel="Chord loop" accessibilityValue={{ text: `${harmonySummary}, ${state.harmony.barsPerChord} bars each` }}>
              <Text style={styles.note}>{harmonySummary}</Text>
            </View>
            <Stepper
              label="Bars per chord"
              value={state.harmony.barsPerChord}
              onChange={(v) => patchHarmony({ barsPerChord: v })}
              min={1}
              max={8}
              format={(v) => (v === 1 ? '1 bar' : `${v} bars`)}
            />
          </Section>


          <Section title="Scene tools">
            <Note>
              Each scene remembers its drums, bass drone on/off and voicing, chord pad, harmony, swing, and filter movement. Tempo, key, outputs, fades and MIDI routing stay the same in every scene. Changes you make are saved into the current scene.
            </Note>
            <Stepper
              label="What to copy"
              value={copyWhat}
              onChange={setCopyWhat}
              min={0}
              max={SCENE_COPY_PARTS.length - 1}
              format={(v) => SCENE_COPY_PARTS[v]}
              hint="The whole scene, or just one part of it. Only that part of the other scene is replaced"
            />
            <Stepper
              label="Copy to scene"
              value={copyTarget}
              onChange={setCopyTarget}
              min={1}
              max={SCENE_COUNT}
              format={(v) => sceneLabel(state, v - 1)}
              hint="Pick where to copy, then press the copy button"
            />
            <ActionButton
              label={`Copy ${copyWhat === 0 ? 'scene' : SCENE_COPY_PARTS[copyWhat].toLowerCase()} from scene ${state.activeScene + 1} to scene ${copyTarget}`}
              onPress={() => copySceneTo(copyTarget - 1)}
            />
            <Stepper
              label="After this scene"
              value={state.advance.mode}
              onChange={(v) => patchAdvance({ mode: v })}
              min={0}
              max={ADVANCE_MODE_NAMES.length - 1}
              format={(v) => ADVANCE_MODE_NAMES[v]}
              hint="Whether this scene moves on by itself after a while. Each scene has its own setting. Freeze holds it."
            />
            {state.advance.mode > 0 && (
              <>
                <Stepper label={state.advance.mode === 4 ? 'End after' : 'Move on after'} value={state.advance.count} onChange={(v) => patchAdvance({ count: v })} min={1} max={64} bigStep={4} format={(v) => `${v}`} />
                <Stepper
                  label="Counted in"
                  value={state.advance.unit}
                  onChange={(v) => patchAdvance({ unit: v })}
                  min={0}
                  max={ADVANCE_UNIT_NAMES.length - 1}
                  format={(v) => ADVANCE_UNIT_NAMES[v]}
                  hint="Bars, or runs through the chord loop"
                />
                {state.advance.mode === 2 && (
                  <Stepper label="Go to scene" value={state.advance.target + 1} onChange={(v) => patchAdvance({ target: v - 1 })} min={1} max={SCENE_COUNT} />
                )}
              </>
            )}
          </Section>

          <Section title="Breathing">
            <Note>
              Lets a scene change by itself, counted in bars from the start of the scene. A layer keeps its normal setting for a while, then changes for a while, then comes back. The chords and the key never change. A scene always starts in its normal state. Each scene has its own settings.
            </Note>
            <Stepper
              label="Breathing preset"
              value={state.motion.preset}
              onChange={chooseMotionPreset}
              min={0}
              max={MOTION_PRESET_NAMES.length - 1}
              format={(v) => MOTION_PRESET_NAMES[v]}
              hint="Off, Gentle, Wide or Sparse sets all the rules below at once. Changing any rule yourself makes it Custom."
            />
            <View accessible accessibilityLabel="Right now" accessibilityValue={{ text: motionSummary }}>
              <Text style={styles.note}>{motionSummary}</Text>
            </View>
          </Section>

          <Section title="Bass breathing">
            <Stepper
              label="Bass: stay normal for"
              value={state.motion.bass.baseBars}
              onChange={(v) => patchMotionRule('bass', { baseBars: v })}
              min={0}
              max={64}
              bigStep={4}
              format={barsText}
              hint="How long the bass keeps its normal setting. Off means it never changes."
            />
            {state.motion.bass.baseBars > 0 && (
              <>
                <Stepper
                  label="Bass: what changes"
                  value={state.motion.bass.kind}
                  onChange={(v) => patchMotionRule('bass', { kind: v })}
                  min={0}
                  max={BASS_KIND_NAMES.length - 1}
                  format={(v) => BASS_KIND_NAMES[v]}
                  hint="Either it switches between following the chords and staying on the key, or it drops out completely. A drop-out eases out with the fade time, and comes back right on the beat at full strength."
                />
                <Stepper label={state.motion.bass.kind === 1 ? 'Bass: then drop out for' : 'Bass: then switch for'} value={state.motion.bass.altBars} onChange={(v) => patchMotionRule('bass', { altBars: v })} min={1} max={64} bigStep={4} format={barsText} />
                <Stepper label="Bass: chance of changing" value={state.motion.bass.chance} onChange={(v) => patchMotionRule('bass', { chance: v })} min={10} max={100} step={10} format={(v) => `${v} percent`} hint="At 100 it always changes on time. Lower, and sometimes it stays as it is for another round." />
              </>
            )}
          </Section>

          <Section title="Pad breathing">
            <Stepper
              label="Pad: stay normal for"
              value={state.motion.pad.baseBars}
              onChange={(v) => patchMotionRule('pad', { baseBars: v })}
              min={0}
              max={64}
              bigStep={4}
              format={barsText}
              hint="How long the pad keeps its normal setting. Off means it never changes."
            />
            {state.motion.pad.baseBars > 0 && (
              <>
                <Stepper
                  label="Pad: what changes"
                  value={state.motion.pad.kind}
                  onChange={(v) => patchMotionRule('pad', { kind: v })}
                  min={0}
                  max={PAD_KIND_NAMES.length - 1}
                  format={(v) => PAD_KIND_NAMES[v]}
                  hint="Either it switches to a steady fifths drone, or it drops out completely. A drop-out eases out with the fade time, and comes back right on the beat at full strength."
                />
                <Stepper label={state.motion.pad.kind === 1 ? 'Pad: then drop out for' : 'Pad: then fifths for'} value={state.motion.pad.altBars} onChange={(v) => patchMotionRule('pad', { altBars: v })} min={1} max={64} bigStep={4} format={barsText} />
                <Stepper label="Pad: chance of changing" value={state.motion.pad.chance} onChange={(v) => patchMotionRule('pad', { chance: v })} min={10} max={100} step={10} format={(v) => `${v} percent`} />
              </>
            )}
          </Section>

          <Section title="Drum breathing">
            <Stepper
              label="Drums: wait before coming in"
              value={state.motion.drums.introBars}
              onChange={(v) => patchBreakdown({ introBars: v })}
              min={0}
              max={64}
              bigStep={4}
              format={(v) => (v === 0 ? 'no wait' : barsText(v))}
              hint="The scene starts without drums, and they come in at full strength on a bar line after this many bars. Then the settings below carry on from there"
            />
            <Stepper
              label="Drums: play for"
              value={state.motion.drums.baseBars}
              onChange={(v) => patchBreakdown({ baseBars: v })}
              min={0}
              max={64}
              bigStep={4}
              format={barsText}
              hint="How long the drums play normally before a breakdown. Off means no breakdowns."
            />
            {state.motion.drums.baseBars > 0 && (
              <>
                <Stepper label="Drums: then break down for" value={state.motion.drums.breakBars} onChange={(v) => patchBreakdown({ breakBars: v })} min={1} max={32} format={barsText} />
                <Stepper label="Drums: chance of breaking down" value={state.motion.drums.chance} onChange={(v) => patchBreakdown({ chance: v })} min={10} max={100} step={10} format={(v) => `${v} percent`} />
                <Stepper label="Breakdown style" value={state.motion.drums.style} onChange={(v) => patchBreakdown({ style: v })} min={0} max={BREAKDOWN_NAMES.length - 1} format={(v) => BREAKDOWN_NAMES[v]} hint="Full takes every drum out. Light takes out the kick and snare. Kick only leaves just the kick. They ease out with the drum fade time and come back right on the beat at full strength." />
              </>
            )}
          </Section>

          <Section title="Evolving patterns">
            <Stepper
              label="Patterns change every"
              value={state.evolve.everyBars}
              onChange={(v) => patch({ evolve: { ...state.evolve, everyBars: v } })}
              min={0}
              max={32}
              format={(v) => (v === 0 ? 'off' : `${v} bars`)}
              hint="Each drum except the kick may gain or lose a hit, or move one step. Saved in each scene. Freeze pauses it"
            />
            <Stepper
              label="Chance of a change"
              value={state.evolve.chance}
              onChange={(v) => patch({ evolve: { ...state.evolve, chance: v } })}
              min={0}
              max={100}
              step={5}
              format={(v) => `${v} percent`}
            />
            <Stepper
              label="Back to the original after"
              value={state.evolve.returnAfter}
              onChange={(v) => patch({ evolve: { ...state.evolve, returnAfter: v } })}
              min={1}
              max={16}
              format={(v) => `${v} changes`}
              hint="Each drum returns to its own pattern after this many changes. A new scene always starts from the originals"
            />
          </Section>

          <Section title="Drum fills">
            <Toggle label="Drum fills" value={state.fill.enabled} onChange={(v) => patchFill({ enabled: v })} hint="Short bursts of snare and toms in the last beats of a bar, landing on the downbeat. The normal drums drop out for the fill. Saved in each scene" />
            {state.fill.enabled && (
              <>
                <Stepper label="Fill every" value={state.fill.everyBars} onChange={(v) => patchFill({ everyBars: v })} min={0} max={32} bigStep={4} format={(v) => (v === 0 ? 'not on a count' : `${v} bars`)} hint="Counted in bars from the start of the scene" />
                <Toggle label="Fill before a scene change" value={state.fill.beforeScene} onChange={(v) => patchFill({ beforeScene: v })} hint="In the bar before a scene you switched to, or one that moves on by itself" />
                <Toggle label="Fill as the drums come back" value={state.fill.afterBreakdown} onChange={(v) => patchFill({ afterBreakdown: v })} hint="In the bar before the drums return from a breakdown" />
                <Stepper label="Fill length" value={state.fill.maxBeats} onChange={(v) => patchFill({ maxBeats: v })} min={1} max={2} format={(v) => (v === 1 ? 'up to 1 beat' : 'up to 2 beats')} hint="Each fill is a different length within this" />
                <Stepper label="Fill density" value={state.fill.density} onChange={(v) => patchFill({ density: v })} min={0} max={100} step={10} format={(v) => `${v} percent`} hint="How many of the sixteenth notes are played" />
                <Stepper label="Fill chance" value={state.fill.chance} onChange={(v) => patchFill({ chance: v })} min={10} max={100} step={10} format={(v) => `${v} percent`} hint="How often a due fill actually plays. A fill you ask for with a key or pedal always plays" />
                <ActionButton flick label="Play a fill now" hint="Plays a fill in the last beats of this bar, or of the next one" onPress={() => engine.playFill()} />
                <View accessible accessibilityLabel="Fills" accessibilityValue={{ text: describeFill(state.fill, fillPalette(state.drums).length) }}>
                  <Text style={styles.note}>{describeFill(state.fill, fillPalette(state.drums).length)}</Text>
                </View>
              </>
            )}
          </Section>

          <Section title="Transitions in this scene">
            <Note>
              The transition sounds themselves are set once, lower down on this tab. Here you choose whether this scene uses each one. A sound that is switched off on the Sound tab stays off everywhere.
            </Note>
            <Toggle label="Scene start sound in this scene" value={state.transitionUse.entrance} onChange={(v) => patchTransitionUse('entrance', v)} hint="Plays as this scene starts" />
            <Toggle label="Drums break sound in this scene" value={state.transitionUse.drumBreak} onChange={(v) => patchTransitionUse('drumBreak', v)} hint="Plays as the drums drop out in a breakdown" />
            <Toggle label="Drums return sound in this scene" value={state.transitionUse.drumReturn} onChange={(v) => patchTransitionUse('drumReturn', v)} hint="Plays as the drums come back" />
            <Toggle label="Recurring sound in this scene" value={state.transitionUse.recurring} onChange={(v) => patchTransitionUse('recurring', v)} hint="The sound that comes round every so many bars or at the end of each chord loop" />
          </Section>

          <Section title="Transition sounds">
            <Note>
              Sounds made inside MidiBed from noise, to mark a change. A lead-in (Wave, Wind) starts before the change and rises into it. Thunder, Boom and Crash play on the change itself. These settings are the same in every scene; each scene can switch them off under Transitions in this scene. They play through MidiBed's own sound, even when the built-in test sound is off, and their level is set here in MidiBed. Noise sounds are much louder than the Boom at the same level, so they usually need a lower setting.
            </Note>
            <Stepper
              label="Shortest lead-in"
              value={state.transitionMinEighths}
              onChange={(v) => patch({ transitionMinEighths: v })}
              min={0}
              max={8}
              format={eighthsText}
              hint="If a lead-in has less time than this before the change, it is skipped and only its falling sound plays on the beat. Wave plays its falling half, Wind plays a Crash."
            />
            <Toggle
              label="Sound pack swells start on the bar"
              value={state.swellOnBar}
              onChange={(v) => patch({ swellOnBar: v })}
              hint="Off: the loudest part of the swell lands on the bar line, so it builds up into the change. On: the swell starts on the bar line and blooms after it"
            />
          </Section>

          {([
            ['entrance', 'Scene start', 'Plays when a scene starts, timed to the bar line. Switching scenes while playing waits for the next bar.'],
            ['drumBreak', 'Drums break', 'Plays as the drums drop out in a breakdown. A lead-in rises into the moment they drop.'],
            ['drumReturn', 'Drums return', 'Plays as the drums come back from a breakdown, so a lead-in rises into the kick on the downbeat.'],
          ] as const).map(([which, word, about]) => {
            const t = state.transitions[which];
            return (
              <Section key={which} title={`${word} sound`}>
                <Note>{about}</Note>
                <Toggle label={`${word} sound`} value={t.on} onChange={(v) => patchTransition(which, { on: v })} />
                {t.on && (
                  <Stepper
                    label={`${word}: sound from`}
                    value={t.source}
                    onChange={(v) => patchTransition(which, { source: v })}
                    min={0}
                    max={1}
                    format={(v) => (v === 0 ? 'The noise generator' : 'A swell from a sound pack')}
                    hint="Noise made inside MidiBed, or one of your recorded swells from a pack"
                  />
                )}
                {t.on && t.source === 1 && (
                  <>
                    {renderPackPick(word, t.packId, t.packGroup, (p) => patchTransition(which, p))}
                    <Stepper label={`${word}: level`} value={t.level} onChange={(v) => patchTransition(which, { level: v })} min={5} max={100} step={5} format={(v) => `${v} percent`} />
                    <ActionButton
                      flick
                      label={`Hear the ${word.toLowerCase()} sound`}
                      hint="Plays one swell from the group now"
                      onPress={() => {
                        const g = packEngine[which];
                        if (g >= 0) engine.playPackTransitionNow(g, t.level / 100);
                        else announceLater('Choose a pack and a group first', 100);
                      }}
                    />
                  </>
                )}
                {t.on && t.source !== 1 && (
                  <>
                    <Stepper
                      label={`${word}: shape`}
                      value={t.shape}
                      onChange={(v) => patchTransition(which, { shape: v })}
                      min={0}
                      max={NOISE_SHAPE_NAMES.length - 1}
                      format={(v) => NOISE_SHAPE_NAMES[v]}
                      hint={NOISE_SHAPE_HINTS[t.shape]}
                    />
                    <Stepper label={`${word}: noise colour`} value={t.color} onChange={(v) => patchTransition(which, { color: v })} min={0} max={NOISE_COLOR_NAMES.length - 1} format={(v) => NOISE_COLOR_NAMES[v]} hint="White is bright, pink is balanced, brown is deep" />
                    <Stepper
                      label={isLeadIn(t.shape) ? `${word}: rises over` : `${word}: lasts`}
                      value={t.beats}
                      onChange={(v) => patchTransition(which, { beats: v })}
                      min={1}
                      max={32}
                      bigStep={4}
                      format={(v) => (v === 1 ? '1 beat' : `${v} beats`)}
                    />
                    <Stepper label={`${word}: level`} value={t.level} onChange={(v) => patchTransition(which, { level: v })} min={5} max={100} step={5} format={(v) => `${v} percent`} />
                    <ActionButton
                      flick
                      label={`Hear the ${word.toLowerCase()} sound`}
                      hint="Plays it once now, so you can judge the shape, colour and level"
                      onPress={() => engine.playTransitionNow(t.shape, t.color, t.beats, t.level / 100)}
                    />
                  </>
                )}
              </Section>
            );
          })}

          <Section title="Recurring sound">
            <Note>
              A sound that comes round now and then inside a scene: every few bars, or at the end of each chord loop. It skips the first loop of a scene, which is where the scene start sound belongs. The settings are the same in every scene; each scene can switch it off under Transitions in this scene. If the rise is longer than the gap between sounds, a later sound joins its sweep part-way.
            </Note>
            <Toggle label="Recurring sound" value={state.recurring.on} onChange={(v) => patchRecurring({ on: v })} />
            {state.recurring.on && (
              <>
                <Stepper label="Recurring: when" value={state.recurring.when} onChange={(v) => patchRecurring({ when: v })} min={0} max={RECURRING_WHEN_NAMES.length - 1} format={(v) => RECURRING_WHEN_NAMES[v]} hint="Either every so many bars, or at the end of each run through the chords" />
                {state.recurring.when === 0 ? (
                  <Stepper label="Recurring: every" value={state.recurring.everyBars} onChange={(v) => patchRecurring({ everyBars: v })} min={1} max={64} bigStep={4} format={(v) => (v === 1 ? '1 bar' : `${v} bars`)} />
                ) : (
                  <View accessible accessibilityLabel="Chord loop length" accessibilityValue={{ text: `${recurringSpacing(state.recurring, state.harmony)} bars` }}>
                    <Text style={styles.note}>The chord loop is {recurringSpacing(state.recurring, state.harmony)} bars long.</Text>
                  </View>
                )}
                <Stepper label="Recurring: chance" value={state.recurring.chance} onChange={(v) => patchRecurring({ chance: v })} min={10} max={100} step={10} format={(v) => `${v} percent`} hint="At 100 it plays every time. Lower, and it sometimes lets a turn pass." />
                <Stepper
                  label="Recurring: sound from"
                  value={state.recurring.source}
                  onChange={(v) => patchRecurring({ source: v })}
                  min={0}
                  max={1}
                  format={(v) => (v === 0 ? 'The noise generator' : 'A swell from a sound pack')}
                  hint="With a pack swell, the shape, colour and length settings below are not used: the recording has its own length"
                />
                {state.recurring.source === 1 && renderPackPick('Recurring', state.recurring.packId, state.recurring.packGroup, (p) => patchRecurring(p))}
                <Stepper label="Recurring: variety" value={state.recurring.vary} onChange={(v) => patchRecurring({ vary: v })} min={0} max={RECURRING_VARY_NAMES.length - 1} format={(v) => RECURRING_VARY_NAMES[v]} />
                {state.recurring.vary === 0 ? (
                  <Stepper label="Recurring: shape" value={state.recurring.shape} onChange={(v) => patchRecurring({ shape: v })} min={0} max={NOISE_SHAPE_NAMES.length - 1} format={(v) => NOISE_SHAPE_NAMES[v]} hint={NOISE_SHAPE_HINTS[state.recurring.shape]} />
                ) : (
                  NOISE_SHAPE_NAMES.map((name, i) => (
                    <Toggle key={name} label={`Recurring: use ${name}`} value={state.recurring.shapes[i]} onChange={(v) => toggleRecurringShape(i, v)} hint={NOISE_SHAPE_HINTS[i]} />
                  ))
                )}
                <Stepper label="Recurring: colour choice" value={state.recurring.colorMode} onChange={(v) => patchRecurring({ colorMode: v })} min={0} max={RECURRING_COLOR_NAMES.length - 1} format={(v) => RECURRING_COLOR_NAMES[v]} />
                {state.recurring.colorMode === 0 && (
                  <Stepper label="Recurring: noise colour" value={state.recurring.color} onChange={(v) => patchRecurring({ color: v })} min={0} max={NOISE_COLOR_NAMES.length - 1} format={(v) => NOISE_COLOR_NAMES[v]} />
                )}
                <Stepper label="Recurring: length" value={state.recurring.beats} onChange={(v) => patchRecurring({ beats: v })} min={1} max={32} bigStep={4} format={(v) => (v === 1 ? '1 beat' : `${v} beats`)} hint="One length for every shape. Lead-ins rise over this long; the others last this long." />
                <Stepper label="Recurring: level" value={state.recurring.level} onChange={(v) => patchRecurring({ level: v })} min={5} max={100} step={5} format={(v) => `${v} percent`} />
                <ActionButton
                  flick
                  label="Hear the recurring sound"
                  hint="Plays one now, with the first shape you have ticked or chosen"
                  onPress={() => {
                    const r = state.recurring;
                    if (r.source === 1) {
                      if (packEngine.recurring >= 0) engine.playPackTransitionNow(packEngine.recurring, r.level / 100);
                      else announceLater('Choose a pack and a group first', 100);
                      return;
                    }
                    const shape = r.vary === 0 ? r.shape : Math.max(0, r.shapes.findIndex(Boolean));
                    engine.playTransitionNow(shape, r.colorMode === 1 ? 1 : r.color, r.beats, r.level / 100);
                  }}
                />
              </>
            )}
          </Section>
            </>
          )}
          {tab === 'setup' && (
            <>
          <Section title="About this build">
            <View accessible accessibilityLabel="This build" accessibilityValue={{ text: buildText }}>
              <Text style={styles.note}>{`This build: ${buildText}`}</Text>
            </View>
          </Section>
          <Section title="Explanations">
            <Toggle label="Show explanations" value={state.showNotes} onChange={(v) => patch({ showNotes: v })} hint="The sentences of help text on the screens. Switch off to move through faster" />
            <Toggle label="Read hints" value={state.readHints} onChange={(v) => patch({ readHints: v })} hint="The extra line VoiceOver speaks after a control, such as how to change it" />
          </Section>
          <Section title="Keyboard shortcuts">
            <Note>
              Keys from a keyboard, or a braille display that types like one (such as the Hable One). They work while MidiBed is on screen: iOS does not deliver keys to an app in the background. The magic tap and the three-finger swipes still work as before. While you type in a text field the keys go there instead.
            </Note>
            <Toggle label="Keyboard shortcuts" value={state.shortcuts} onChange={(v) => patch({ shortcuts: v })} />
            <View accessible accessibilityLabel="Last key received" accessibilityValue={{ text: lastKeyText }}>
              <Text style={styles.note}>{`Last key received: ${lastKeyText}`}</Text>
            </View>
            {SHORTCUT_HELP.map((line) => (
              <Note key={line}>
                {line}
              </Note>
            ))}
          </Section>

          <Section title="MIDI controller">
            <Toggle label="MIDI controller" value={state.midiControl.enabled} onChange={(v) => patch({ midiControl: { ...state.midiControl, enabled: v } })} hint="Lets a MIDI foot pedal or keyboard run the same actions as the keys. It works while another app is in front." />
            <Stepper
              label="MIDI controller channel"
              value={state.midiControl.channel + 1}
              onChange={(v) => patch({ midiControl: { ...state.midiControl, channel: Math.max(0, Math.min(16, v)) - 1 } })}
              min={0}
              max={16}
              format={(v) => (v === 0 ? 'any channel' : `channel ${v}`)}
              hint="Listen to one channel only, so a pedal shared with other apps can use a different channel for each"
            />
            <Stepper
              label="Action to map"
              value={learnIdx}
              onChange={(v) => {
                setLearnIdx(Math.max(0, Math.min(MIDI_ACTIONS.length - 1, v)));
                learningRef.current = null;
                setLearning(false);
              }}
              min={0}
              max={MIDI_ACTIONS.length - 1}
              wrap
              bigStep={10}
              format={(v) => `${MIDI_ACTIONS[v].label}, ${describeTrigger(parseMidiMap(state.midiControl.map)[MIDI_ACTIONS[v].id])}`}
              hint="Choose an action, then press Learn and press a button on the controller"
            />
            <ActionButton
              label={learning ? 'Waiting for a button' : 'Learn'}
              hint="Then press a button on the controller. The next message it sends is assigned to the chosen action"
              onPress={() => {
                learningRef.current = learning ? null : MIDI_ACTIONS[learnIdx].id;
                setLearning(!learning);
                announceLater(learning ? 'Cancelled' : 'Press a button on the controller', 100);
              }}
            />
            <ActionButton
              label="Clear this mapping"
              onPress={() => {
                setState((s) => ({ ...s, midiControl: { ...s.midiControl, map: clearTrigger(s.midiControl.map, MIDI_ACTIONS[learnIdx].id) } }));
                announceLater('Cleared', 100);
              }}
            />
            <Stepper
              label="A quick double press does"
              value={Math.max(0, otherActions().findIndex((a) => a.id === parseDoubleMap(state.midiControl.double)[MIDI_ACTIONS[learnIdx].id]) + 1)}
              onChange={(v) =>
                setState((s) => ({
                  ...s,
                  midiControl: { ...s.midiControl, double: setDouble(s.midiControl.double, MIDI_ACTIONS[learnIdx].id, v <= 0 ? null : otherActions()[v - 1].id) },
                }))
              }
              min={0}
              max={otherActions().length}
              wrap
              bigStep={10}
              format={(v) => (v === 0 ? 'nothing extra' : otherActions()[v - 1].label)}
              hint="For the action chosen above. The first press runs at once; a quick second press does this instead of repeating it. If the first press was an on or off switch, it is put back first"
            />
            <Stepper
              label="Holding the button does"
              value={Math.max(0, otherActions().findIndex((a) => a.id === parseHoldMap(state.midiControl.hold)[MIDI_ACTIONS[learnIdx].id]) + 1)}
              onChange={(v) =>
                setState((s) => ({
                  ...s,
                  midiControl: { ...s.midiControl, hold: setHold(s.midiControl.hold, MIDI_ACTIONS[learnIdx].id, v <= 0 ? null : otherActions()[v - 1].id) },
                }))
              }
              min={0}
              max={otherActions().length}
              wrap
              bigStep={10}
              format={(v) => (v === 0 ? 'nothing extra' : otherActions()[v - 1].label)}
              hint="For the action chosen above. Needs the pedal's button in Momentary mode, so it sends a message when you let go. The button then waits to see which you meant: let go quickly and the first action runs as you let go, keep holding and only this runs"
            />
            <Toggle
              label="My pedal sends a message when I let go"
              value={state.midiControl.releases}
              onChange={(v) => patch({ midiControl: { ...state.midiControl, releases: v } })}
              hint="Switch on for a pedal in Momentary mode. Otherwise a button learns this only after its first release, and its first press after starting the app acts at once. Leave off for a pedal in Single mode, or a tap would never run"
            />
            <Stepper
              label="Hold time"
              value={state.midiControl.holdMs}
              onChange={(v) => patch({ midiControl: { ...state.midiControl, holdMs: v } })}
              min={300}
              max={2500}
              step={100}
              format={(v) => `${v} milliseconds`}
            />
            <Stepper
              label="Double press speed"
              value={state.midiControl.doubleMs}
              onChange={(v) => patch({ midiControl: { ...state.midiControl, doubleMs: v } })}
              min={200}
              max={800}
              step={50}
              format={(v) => `within ${v} milliseconds`}
            />
            <Toggle
              label="Say when a MIDI device connects or disconnects"
              value={state.midiControl.announceDevices}
              onChange={(v) => patch({ midiControl: { ...state.midiControl, announceDevices: v } })}
              hint="For a Bluetooth pedal that drops out. A disconnect is announced after a moment, unless the device comes straight back"
            />
            <View accessible accessibilityLabel="MIDI devices connected" accessibilityValue={{ text: deviceNames.length ? deviceNames.join(', ') : 'none' }}>
              <Text style={styles.note}>{`MIDI devices connected: ${deviceNames.length ? deviceNames.join(', ') : 'none'}`}</Text>
            </View>
            <View accessible accessibilityLabel="Last MIDI received" accessibilityValue={{ text: lastMidiText }}>
              <Text style={styles.note}>{`Last MIDI received: ${lastMidiText}`}</Text>
            </View>
          </Section>

          <Section title="Sound packs">
            <Note>
              A pack is a folder of your own recorded sounds, with a subfolder for each group (for example solid hits, light ticks, swells). Choose the folder and MidiBed copies the sounds in; its subfolders become the groups. Then give a drum the built-in sound called Sample pack on the Parts tab and choose the pack and a group. Up to {MAX_PACK_GROUPS} groups can be in use at once.
            </Note>
            <ActionButton label="Add a sound pack folder" onPress={() => void importPackFolder()} />
            {packNote ? (
              <View accessible accessibilityLabel="Sound pack status" accessibilityValue={{ text: packNote }}>
                <Text style={styles.note}>{packNote}</Text>
              </View>
            ) : null}
            {packNames(packLibrary).length > 0 && (
              <>
                <Stepper
                  label="Pack"
                  value={Math.min(packView, packNames(packLibrary).length - 1)}
                  onChange={setPackView}
                  min={0}
                  max={packNames(packLibrary).length - 1}
                  format={(v) => {
                    const n = packNames(packLibrary)[v];
                    return `${n}, ${packLibrary.filter((p) => p.pack === n).length} sounds`;
                  }}
                />
                <View accessible accessibilityLabel="Groups in this pack" accessibilityValue={{ text: groupNames(packLibrary, packNames(packLibrary)[Math.min(packView, packNames(packLibrary).length - 1)]).join(', ') }}>
                  <Text style={styles.note}>{`Groups: ${groupNames(packLibrary, packNames(packLibrary)[Math.min(packView, packNames(packLibrary).length - 1)]).join(', ')}`}</Text>
                </View>
                <ActionButton label="Remove this pack" onPress={() => removePack(packNames(packLibrary)[Math.min(packView, packNames(packLibrary).length - 1)])} />
              </>
            )}
          </Section>
          <Section title="Back up and restore my settings">
            <Note>
              Saves every setting (journeys, scenes, favorites, the pedal buttons and the rest) to one file, so you can carry them to another install of MidiBed, for example the signed version. The file is in the backup folder of the MidiBed folder in the Files app. To restore, choose Restore and pick the file; you can look in the On My iPhone area for the other MidiBed folder. The loops themselves are audio and are not inside the file.
            </Note>
            <ActionButton label="Back up my settings now" onPress={backUpSettings} />
            {backupPath && (
              <ActionButton
                label="Share the backup file"
                hint="Opens the share sheet: AirDrop, Files, Dropbox, mail"
                onPress={() => {
                  shareFile(backupPath);
                }}
              />
            )}
            <ActionButton label="Restore settings from a backup file" onPress={confirmRestore} />
            {backupNote ? (
              <View accessible accessibilityLabel="Backup status" accessibilityValue={{ text: backupNote }}>
                <Text style={styles.note}>{backupNote}</Text>
              </View>
            ) : null}
          </Section>
          <Section title="Grooves and journeys from a file">
            <Note>
              Add grooves, rhythms and journeys from a file without a new build, for example one that sits in Dropbox. Choose Load, then pick the file in the Files list (Dropbox shows there when its app is on the phone). Everything in the file is added: a journey never replaces one you have, and a groove only replaces one of yours with the same name. You can also save your own grooves and a journey to a file to keep or share.
            </Note>
            <ActionButton label="Load grooves and journeys from a file" onPress={() => void loadGrooveFileFromPhone()} />
            <ActionButton label="Save my grooves to a file" onPress={() => saveGrooveFile('grooves')} />
            <ActionButton label="Save this journey and my grooves to a file" onPress={() => saveGrooveFile('thisJourney')} />
            <ActionButton label="Save all journeys and my grooves to a file" onPress={() => saveGrooveFile('allJourneys')} />
            {grooveFilePath && (
              <ActionButton
                label="Share the grooves file"
                hint="Opens the share sheet: AirDrop, Files, Dropbox, mail"
                onPress={() => {
                  shareFile(grooveFilePath);
                }}
              />
            )}
            {fileNote ? (
              <View accessible accessibilityLabel="File status" accessibilityValue={{ text: fileNote }}>
                <Text style={styles.note}>{fileNote}</Text>
              </View>
            ) : null}
          </Section>
          <Section title="Record a MIDI file">
            <Note>
              Records what the parts play (bass, pad, keys, MidiDancer, drums) as a MIDI file with a track for each part, at the journey's tempo, starting exactly on a bar line. Drop it into your recording program on a bar line, with the tempo set the same, and it lines up. Start recording before you press Play, and the file begins at the first bar. The file is also kept in the Files app, under MidiBed.
            </Note>
            <ActionButton
              label={recState === 'off' ? 'Start recording' : recState === 'armed' ? 'Cancel recording' : 'Stop recording and save'}
              onPress={() => (recState === 'off' ? engine.startRecording() : engine.stopRecording())}
            />
            <View accessible accessibilityLabel="Recording status" accessibilityValue={{ text: recNote || 'Not recording' }}>
              <Text style={styles.note}>{recNote || 'Not recording.'}</Text>
            </View>
            {recPath && (
              <ActionButton
                label="Share the last recording"
                hint="Opens the share sheet: AirDrop, Files, Dropbox, mail"
                onPress={() => {
                  shareFile(recPath);
                }}
              />
            )}
          </Section>
          <Section title="Live link to a recording program">
            <Note>
              Sends what the parts play to your computer over wifi as a Network MIDI session, so a program such as Reaper can play instruments from it live. The phone and the computer must be on the same network. On the computer, install the free rtpMIDI driver, make the phone join its session, and choose the session as a MIDI input in the recording program. Give each part its own track, set to that part's MIDI channel.
            </Note>
            <Toggle
              label="Send MIDI over the network"
              value={state.network.on}
              onChange={(v) => patch({ network: { ...state.network, on: v } })}
              hint="Makes this phone appear as a Network MIDI session. Switch off when you are not recording."
            />
            <ActionButton
              label="Check the connection"
              onPress={() => {
                const info = engine.networkInfo();
                const note = !info
                  ? 'The engine is not available.'
                  : !info.enabled
                  ? 'Network MIDI is off. Switch on Send MIDI over the network first.'
                  : `On as ${info.name}, port ${info.port}. ${info.connections === 0 ? 'No computer is connected yet.' : info.connections === 1 ? 'One computer is connected.' : `${info.connections} computers are connected.`}`;
                setNetNote(note);
                announceLater(note, 100);
              }}
            />
            {netNote ? (
              <View accessible accessibilityLabel="Connection status" accessibilityValue={{ text: netNote }}>
                <Text style={styles.note}>{netNote}</Text>
              </View>
            ) : null}
            <Toggle
              label="Tell the recording program to record when I press Play"
              value={state.network.record}
              onChange={(v) => patch({ network: { ...state.network, record: v } })}
              hint="Sends a record message just before the music starts, and a stop message when MidiBed stops. Leave off to just play while you set up sounds."
            />
            <Stepper
              label="Wait before the music"
              value={state.network.preroll}
              onChange={(v) => patch({ network: { ...state.network, preroll: v } })}
              min={0}
              max={PREROLLS.length - 1}
              format={(v) => PREROLLS[v].label}
              hint="How long the music waits after the record message, so the recording program is ready. A bar or two gives a count-in."
            />
            <Stepper
              label="Record message MIDI channel"
              value={state.network.channel}
              onChange={(v) => patch({ network: { ...state.network, channel: v } })}
              min={0}
              max={15}
              format={(v) => `${v + 1}`}
              hint="Channel 16 is not used by any part"
            />
            <Stepper
              label="Record message control number"
              value={state.network.startCC}
              onChange={(v) => patch({ network: { ...state.network, startCC: v } })}
              min={0}
              max={127}
              bigStep={10}
            />
            <Stepper
              label="Stop message control number"
              value={state.network.stopCC}
              onChange={(v) => patch({ network: { ...state.network, stopCC: v } })}
              min={0}
              max={127}
              bigStep={10}
            />
            <ActionButton label="Send the record message now" hint="For teaching the recording program: use its Add shortcut, then press this" onPress={() => engine.sendReaperSignal(true)} />
            <ActionButton label="Send the stop message now" onPress={() => engine.sendReaperSignal(false)} />
          </Section>
          <Section title="Output">
            <Toggle label="Announce breathing changes" value={state.announce} onChange={(v) => patch({ announce: v })} hint="Speaks a short message when a bass, pad or drum change happens by itself" />
            <Stepper
              label="Built-in sound output"
              value={state.outputMode}
              onChange={(v) => patch({ outputMode: v })}
              min={0}
              max={OUTPUT_MODE_NAMES.length - 1}
              format={(v) => OUTPUT_MODE_NAMES[v]}
              hint="Stereo, or mono in both ears, or mono on the left or right side only, for a set-up where one side goes to the PA and the other is your monitor. Only MidiBed's own sound: other apps are not changed"
            />
            <Toggle
              label="Sample-accurate timing"
              value={state.tightTiming}
              onChange={(v) => patch({ tightTiming: v })}
              hint="On: every note of the built-in sound lands on its exact sample, so steady patterns are tight and even. The music then runs a short moment (about a tenth of a second) behind the clock, and apps you send MIDI to are kept in step with it. Off: the older way, notes play as soon as they arrive, with a few milliseconds of unevenness"
            />
            <Toggle label="Send MIDI" value={state.midiOut} onChange={(v) => patch({ midiOut: v })} hint="Sends to other apps as the MidiBed source" />
            <Note>
              Each part can have its own MIDI source, set on the Parts tab under where it goes. The sources are called MidiBed, MidiBed Bass, MidiBed Pad, MidiBed Dancer, MidiBed Keys, MidiBed Drums and MidiBed Loops.
            </Note>
            <Toggle label="Send MIDI clock" value={state.clock} onChange={(v) => patch({ clock: v })} hint="Lets other apps, like DrumJam, follow this tempo while playing" />
            <Toggle
              label="Keep the clock running while stopped"
              value={state.clockAlways}
              onChange={(v) => patch({ clockAlways: v })}
              hint="Keeps sending the clock when MidiBed is stopped, so an app like DrumJam stays locked to the tempo and starts cleanly when you press Play. Only while this app is open"
            />
            <Toggle
              label="Also send MIDI Start and Stop"
              value={state.clockTransport}
              onChange={(v) => patch({ clockTransport: v })}
              hint="Off: only the clock is sent, so an app that follows it is started and stopped by the loop controls instead. On: Play and Stop also send MIDI Start and Stop messages"
            />
            <Toggle label="Built-in test sound" value={state.synthOut} onChange={(v) => patch({ synthOut: v })} hint="Turn off when another app is making the sound" />
          </Section>

          <Section title="Ugly FX: shared reverb and delay">
            <Note>These effects are in MidiBed's own sound only. Each part's amounts are on the Parts tab.</Note>
            <Stepper
              label="Reverb size"
              value={state.fx.size}
              onChange={(v) => patch({ fx: { ...state.fx, size: v } })}
              min={0}
              max={100}
              step={5}
              bigStep={20}
              format={(v) => `${v} percent`}
              hint="From a small room to a long tail"
            />
            <Stepper
              label="Reverb darkness"
              value={state.fx.damp}
              onChange={(v) => patch({ fx: { ...state.fx, damp: v } })}
              min={0}
              max={100}
              step={5}
              bigStep={20}
              format={(v) => `${v} percent`}
              hint="Higher is a darker, softer tail"
            />
            <Stepper
              label="Delay time"
              value={state.fx.delayNote}
              onChange={(v) => patch({ fx: { ...state.fx, delayNote: v } })}
              min={0}
              max={2}
              format={(v) => DELAY_NOTES[v] ?? ''}
              hint="A note length at the current tempo, so the repeats stay in time"
            />
            <Stepper
              label="Delay repeats"
              value={state.fx.repeats}
              onChange={(v) => patch({ fx: { ...state.fx, repeats: v } })}
              min={0}
              max={70}
              step={5}
              bigStep={10}
              format={(v) => `${v} percent`}
              hint="How long the echoes last. Keep it low for a small delay"
            />
          </Section>

          <Section title="Levels and fades">
            <Note>
              Each part's own level and fade times are on the Parts tab. These two settings apply to all parts.
            </Note>
            <Toggle
              label="Send levels to the apps"
              value={state.mixer.send}
              onChange={(v) => patch({ mixer: { ...state.mixer, send: v } })}
              hint="Sends each part's level as a volume control (CC 7, or the loops app's own loop volume). Nothing is sent until this is on, so a synth's own volume is not changed by surprise. There is no EQ: EQ is not a standard MIDI control."
            />
            <Stepper
              label="Fade volume control number"
              value={state.fade.cc}
              onChange={(v) => patchFade({ cc: v })}
              min={0}
              max={127}
              bigStep={10}
              format={(v) => (v === 0 ? 'off' : `CC ${v}`)}
              hint="11 is expression, 7 is volume. Off means bass drone and pad just start and stop."
            />
            <ActionButton
              flick
              label="Send fade control test sweep"
              hint="Sweeps the fade control on the bass drone channel, for MIDI learn. Press Stop first."
              onPress={() => state.fade.cc > 0 && testSweep(state.drone.channel, state.fade.cc)}
            />
            {fadeProfile?.fadeCC !== undefined && state.fade.cc !== fadeProfile.fadeCC && (
              <ActionButton
                label={`Use ${fadeProfile.name} volume control, CC ${fadeProfile.fadeCC}, for fades`}
                onPress={() => patchFade({ cc: fadeProfile.fadeCC as number })}
              />
            )}
          </Section>

          <Section title="My apps">
            <Note>
              Which app each part is sent to is chosen on the Parts tab, under where it goes. Add a synth or drum app that is not in the list here and it gets its own sound favorites.
            </Note>
            <View style={styles.nameBox}>
              <Note>Your own apps. Add a synth or drum app that is not in the list and it gets its own sound favorites.</Note>
              <TextInput
                style={styles.nameInput}
                value={newAppName}
                onChangeText={setNewAppName}
                accessibilityLabel="New app name"
                accessibilityHint={state.readHints ? "Type the name of an app, then use the add button" : undefined}
                maxLength={40}
                autoCorrect={false}
                placeholderTextColor={colors.dim}
                onBlur={() => {
                  engine.reclaimKeys();
                  refreshSoon();
                }}
              />
            </View>
            <ActionButton
              label="Add this app to my apps"
              hint="Then choose it for a part with the app steppers above"
              onPress={() => {
                const r = addCustomApp(state.customApps, newAppName);
                if (!r.id) {
                  announceLater('You can add up to 20 apps', 300);
                  return;
                }
                setState((s) => ({ ...s, customApps: r.json }));
                setNewAppName('');
                announceLater(`Added ${newAppName.trim() || 'My app'}`, 300);
              }}
            />
            {parseCustomApps(state.customApps).map((a) => (
              <ActionButton
                key={a.id}
                label={`Remove ${a.name} from my apps`}
                hint="Parts using it go back to No profile. Its saved favorites are kept"
                onPress={() => {
                  setState((s) => ({
                    ...s,
                    customApps: removeCustomApp(s.customApps, a.id),
                    profiles: Object.fromEntries(Object.entries(s.profiles).map(([k, v]) => [k, v === a.id ? 'none' : v])) as typeof s.profiles,
                  }));
                  announceLater(`Removed ${a.name}`, 300);
                }}
              />
            ))}
          </Section>
            </>
          )}
            </ScrollView>
            </SectionUiContext.Provider>
            </View>
            <TabBar selected={tab} onSelect={(id) => selectTab(id)} />
          </View>
        </Pager>
      </SafeAreaView>
    </SafeAreaProvider>
    </HelpContext.Provider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  columns: { flexDirection: 'row' },
  side: { flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderRightColor: colors.line },
  top: { flexGrow: 0 },
  strip: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6, width: '100%', maxWidth: 760, alignSelf: 'center' },
  // Lines stay a comfortable length on an iPad.
  scroll: { padding: 16, paddingBottom: 60, width: '100%', maxWidth: 760, alignSelf: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  nameBox: { marginBottom: 8 },
  nameInput: {
    fontFamily: fonts.body,
    color: colors.text,
    backgroundColor: colors.bg,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 0,
    minHeight: 48,
    paddingHorizontal: 12,
    fontSize: 17,
  },
  title: { fontFamily: fonts.heading, color: colors.accent, fontSize: 30 },
  journey: { fontFamily: fonts.subheading, color: colors.text, fontSize: 20, textAlign: 'center' },
  warn: { fontFamily: fonts.body, color: colors.warn, marginBottom: 12, fontSize: 15 },
  play: {
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  tabHeading: { fontFamily: fonts.heading, color: colors.text, fontSize: 28, marginBottom: 2 },
  playText: { fontFamily: fonts.heading, color: colors.text, fontSize: 28 },
  sceneRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  sceneBtn: {
    flex: 1,
    minHeight: 64,
    marginHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sceneText: { fontFamily: fonts.heading, color: colors.text, fontSize: 26 },
  sceneTextOn: { color: colors.onText },
  positionBox: { alignItems: 'center', marginBottom: 8 },
  position: { fontFamily: fonts.bold, color: colors.accent, fontSize: 22, fontVariant: ['tabular-nums'] },
  group: { marginBottom: 10, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  note: { fontFamily: fonts.body, color: colors.dim, fontSize: 16, lineHeight: 22, marginTop: 6, marginBottom: 6 },
  pattern: { color: colors.accent, fontSize: 16, fontFamily: 'Courier', marginTop: 8, letterSpacing: 1 },
});
