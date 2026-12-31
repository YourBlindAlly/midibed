import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActionButton, Note, Section, Stepper, Toggle } from './controls';
import { engine } from './engine';
import { CONTROLS_PER_PAGE, PLUGIN_PARTS, PLUGIN_PART_NAMES, PluginChoice, PluginInfo, PluginNews, PluginPart, PluginSlot, LUMBEAT_MODE_CC, LUMBEAT_PATTERN_CONTROLS, isLumbeat, samePlugin } from './plugins';
import { colors, fonts } from './theme';

type Props = {
  part: PluginPart;
  slot: PluginSlot | undefined;
  news: PluginNews | undefined;
  /** The plugins on this device; null while looking. */
  choices: PluginChoice[] | null;
  onLook: () => void;
  onChoose: (choice: PluginChoice | null) => void;
  onLevel: (level: number) => void;
  onChannel: (channel: number) => void;
  onSoundModule: (on: boolean) => void;
  /** Its sound was changed here, so it needs saving. */
  onSoundChanged: () => void;
  onTest: () => void;
  /** The part's effects (PluginEffects.tsx). */
  effects?: React.ReactNode;
  children?: React.ReactNode;
};

/** A row that is flicked up or down where the new value comes back from the plugin. */
function FlickRow({ label, text, onStep, hint }: { label: string; text: string; onStep: (by: number) => void; hint?: string }) {
  return <Stepper label={label} value={0} min={-10} max={10} bigStep={10} format={() => text} onChange={onStep} hint={hint} />;
}

type SoundProps = {
  /** Where the native side keeps this plugin: a part's number, or an effect's place. */
  place: number;
  name: string;
  news: PluginNews | undefined;
  ready: boolean;
  onSoundChanged: () => void;
  /** Controls whose names match this are left out. */
  hide?: RegExp;
  children?: React.ReactNode;
};

/** A plugin's presets and controls, the same for an instrument and for an effect. */
export function PluginSound({ place: n, name, news, ready, onSoundChanged, hide, children }: SoundProps) {
  const [info, setInfo] = useState<PluginInfo | null>(null);
  const [page, setPage] = useState(0);
  const read = useCallback(
    (at: number) => {
      engine
        .pluginInfo(n, at * CONTROLS_PER_PAGE, CONTROLS_PER_PAGE)
        .then((i) => setInfo(i))
        .catch(() => setInfo(null));
    },
    [n],
  );
  // `news` is a new object each time the plugin reports (ready, or a different sound given to it), so this reads it again.
  useEffect(() => {
    if (ready) read(page);
    else setInfo(null);
  }, [ready, news, page, read]);
  useEffect(() => setPage(0), [name, n]);
  const pages = info ? Math.max(1, Math.ceil(info.controlCount / CONTROLS_PER_PAGE)) : 1;
  return (
    <>
      {info && info.presetCount > 0 && (
        <FlickRow
          label={`${name} preset`}
          text={info.preset}
          onStep={(by) => {
            engine
              .stepPluginPreset(n, by)
              .then((preset) => {
                setInfo((i) => i && { ...i, preset });
                onSoundChanged();
                // the controls move with the preset
                setTimeout(() => read(page), 300);
              })
              .catch(() => {});
          }}
        />
      )}
      {children}
      {info && info.controlCount > 0 && (
        <Section inner title={`${name}: plugin controls`}>
          {pages > 1 && (
            <Stepper
              label="Controls shown"
              value={page}
              min={0}
              max={pages - 1}
              wrap
              format={(v) => `${v * CONTROLS_PER_PAGE + 1} to ${Math.min(info.controlCount, (v + 1) * CONTROLS_PER_PAGE)} of ${info.controlCount}`}
              onChange={setPage}
            />
          )}
          {info.controls.filter((c) => !hide?.test(c.name)).map((c) => (
            <FlickRow
              key={c.id}
              label={c.name}
              text={c.value}
              onStep={(by) => {
                engine
                  .stepPluginControl(n, c.id, by)
                  .then((value) => {
                    setInfo((i) => i && { ...i, controls: i.controls.map((o) => (o.id === c.id ? { ...o, value } : o)) });
                    onSoundChanged();
                  })
                  .catch(() => {});
              }}
            />
          ))}
        </Section>
      )}
    </>
  );
}

/** The plugin on one part: which one, its volume, its presets and its controls. */
export function PluginPage({ part, slot, news, choices, onLook, onChoose, onLevel, onChannel, onSoundModule, onSoundChanged, onTest, effects, children }: Props) {
  const n = PLUGIN_PARTS.indexOf(part);
  const name = PLUGIN_PART_NAMES[part];
  const [pick, setPick] = useState(0);
  const [control, setControl] = useState(LUMBEAT_MODE_CC);
  const [sent, setSent] = useState(-1);
  const status = slot ? (news && news.name === slot.name ? news.state : 'loading') : 'none';

  useEffect(() => {
    setControl(slot && isLumbeat(slot) ? LUMBEAT_MODE_CC : 1);
    setSent(-1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot?.kind, slot?.maker, n]);
  // The chooser starts on the plugin in use. Its first place is no plugin, so the plugins count from 1.
  useEffect(() => {
    if (!choices) return;
    const at = slot ? choices.findIndex((c) => samePlugin(c, slot)) : -1;
    setPick(at + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, slot?.kind, slot?.maker, n]);

  const inUse = (c: PluginChoice | undefined) => (c ? !!slot && samePlugin(c, slot) : !slot);
  const pickText = (v: number) => {
    const c = choices?.[v - 1];
    const words = c ? `${c.name}${c.makerName ? `, by ${c.makerName}` : ''}, ${v} of ${choices?.length}` : 'None, built-in sound';
    return inUse(c) ? `${words}, in use` : words;
  };
  const statusText = !slot
    ? 'None. The built-in sound plays.'
    : status === 'ready'
      ? `${slot.name}, ready.${news?.filters ? ` Filter movement turns its ${news.filters}.` : ''}`
      : status === 'trouble'
        ? (news?.message ?? `${slot.name} is not working. The built-in sound plays.`)
        : `${slot.name}, loading. The built-in sound plays until it is ready.`;

  return (
    <Section title={`${name}: plugin`}>
      <View accessible accessibilityLabel={`${name} plugin`} accessibilityValue={{ text: statusText }}>
        <Text style={styles.text}>{statusText}</Text>
      </View>
      <Note>An instrument plugin (AUv3) can play this part inside MidiBed, in place of the built-in sound. The choice and its sound are saved with this journey.</Note>
      {choices === null ? (
        <Text style={styles.text}>Looking for plugins.</Text>
      ) : choices.length === 0 ? (
        <Text style={styles.text}>No instrument plugins were found on this device.</Text>
      ) : (
        <>
          <Stepper
            label="Choose a plugin"
            value={Math.min(pick, choices.length)}
            min={0}
            max={choices.length}
            wrap
            bigStep={10}
            format={pickText}
            onChange={setPick}
            // The one in use is left alone: choosing it again would throw away the sound made with it.
            onChoose={() => {
              const c = choices[Math.min(pick, choices.length) - 1];
              if (!inUse(c)) onChoose(c ?? null);
            }}
            hint="Swipe up or down to look, then double tap to use the one you hear"
          />
          <Note>With VoiceOver off, tap the name to use it.</Note>
        </>
      )}
      <ActionButton label="Look for plugins again" hint="After installing a new one" onPress={onLook} />
      {slot && (
        <>
          {/* If its app is gone from this device the list may be empty, so there is still a way to take it off. */}
          {choices?.length === 0 && <ActionButton label={`Take ${slot.name} off, use the built-in sound`} onPress={() => onChoose(null)} />}
          {status !== 'loading' && <ActionButton label="Restart the plugin" hint="If it has gone quiet or stopped working" onPress={() => engine.restartPlugin(n)} />}
          <ActionButton flick label={`Play a ${name} test sound`} onPress={onTest} />
          <Stepper label={`${slot.name} volume`} value={slot.level} min={0} max={100} step={5} format={(v) => `${v} percent`} onChange={onLevel} />
          <Stepper
            label={`${slot.name} MIDI channel`}
            value={slot.channel + 1}
            min={1}
            max={16}
            onChange={(v) => onChannel(v - 1)}
            hint="Most plugins listen to every channel. Drum machines often want 10"
          />
          {part === 'drums' && isLumbeat(slot) && (
            <Toggle
              label="Sound Module"
              value={slot.soundModule !== false}
              onChange={onSoundModule}
              hint="On, this Lumbeat drummer plays MidiBed's drums instead of its own patterns"
            />
          )}
          {status === 'ready' && (
            <Section inner title={`${slot.name}: send a MIDI control`}>
              <Note>For things a plugin only does by MIDI. Flicking the value sends it to this plugin alone.</Note>
              <Stepper
                label="Control number"
                value={control}
                min={0}
                max={119}
                bigStep={10}
                onChange={(v) => {
                  setControl(v);
                  setSent(-1);
                }}
              />
              <Stepper
                label="Control value"
                value={sent}
                min={-1}
                max={127}
                bigStep={10}
                format={(v) => (v < 0 ? 'nothing sent yet' : `${v} sent`)}
                onChange={(v) => {
                  if (v < 0) return;
                  setSent(v);
                  engine.sendPluginControl(n, control, v);
                  onSoundChanged();
                }}
              />
            </Section>
          )}
          <PluginSound place={n} name={slot.name} news={news} ready={status === 'ready'} onSoundChanged={onSoundChanged} hide={part === 'drums' && isLumbeat(slot) && slot.soundModule !== false ? LUMBEAT_PATTERN_CONTROLS : undefined}>
            {children}
          </PluginSound>
          {effects}
        </>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: fonts.body, color: colors.text, fontSize: 17, lineHeight: 23, marginVertical: 6 },
});
