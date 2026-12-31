import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActionButton, Note, Section, Stepper } from './controls';
import { engine } from './engine';
import { CONTROLS_PER_PAGE, PLUGIN_PARTS, PLUGIN_PART_NAMES, PluginChoice, PluginInfo, PluginNews, PluginPart, PluginSlot, samePlugin } from './plugins';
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
  /** Its sound was changed here, so it needs saving. */
  onSoundChanged: () => void;
  onTest: () => void;
  children?: React.ReactNode;
};

/** A row that is flicked up or down where the new value comes back from the plugin. */
function FlickRow({ label, text, onStep, hint }: { label: string; text: string; onStep: (by: number) => void; hint?: string }) {
  return <Stepper label={label} value={0} min={-10} max={10} bigStep={10} format={() => text} onChange={onStep} hint={hint} />;
}

/** The plugin on one part: which one, its volume, its presets and its controls. */
export function PluginPage({ part, slot, news, choices, onLook, onChoose, onLevel, onSoundChanged, onTest, children }: Props) {
  const n = PLUGIN_PARTS.indexOf(part);
  const name = PLUGIN_PART_NAMES[part];
  const [pick, setPick] = useState(0);
  const [info, setInfo] = useState<PluginInfo | null>(null);
  const [page, setPage] = useState(0);
  const status = slot ? (news && news.name === slot.name ? news.state : 'loading') : 'none';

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
    if (status === 'ready') read(page);
    else setInfo(null);
  }, [status, news, page, read]);
  useEffect(() => {
    setPage(0);
  }, [slot?.kind, slot?.maker, n]);
  // The chooser starts on the plugin in use.
  useEffect(() => {
    if (!choices) return;
    const at = slot ? choices.findIndex((c) => samePlugin(c, slot)) : -1;
    setPick(at < 0 ? 0 : at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, slot?.kind, slot?.maker, n]);

  const chosen = choices?.[Math.min(pick, choices.length - 1)];
  const statusText = !slot
    ? 'None. The built-in sound plays.'
    : status === 'ready'
      ? `${slot.name}, ready.`
      : status === 'trouble'
        ? (news?.message ?? `${slot.name} is not working. The built-in sound plays.`)
        : `${slot.name}, loading. The built-in sound plays until it is ready.`;
  const pages = info ? Math.max(1, Math.ceil(info.controlCount / CONTROLS_PER_PAGE)) : 1;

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
            label="Plugin to choose"
            value={Math.min(pick, choices.length - 1)}
            min={0}
            max={choices.length - 1}
            wrap
            bigStep={10}
            format={(v) => `${choices[v]?.name ?? ''}${choices[v]?.makerName ? `, by ${choices[v].makerName}` : ''}, ${v + 1} of ${choices.length}`}
            onChange={setPick}
            hint="Nothing changes until you press Use"
          />
          {chosen && !(slot && samePlugin(chosen, slot)) && <ActionButton label={`Use ${chosen.name} for ${name}`} onPress={() => onChoose(chosen)} />}
        </>
      )}
      <ActionButton label="Look for plugins again" hint="After installing a new one" onPress={onLook} />
      {slot && (
        <>
          <ActionButton label={`Take ${slot.name} off, use the built-in sound`} onPress={() => onChoose(null)} />
          {status !== 'loading' && <ActionButton label="Restart the plugin" hint="If it has gone quiet or stopped working" onPress={() => engine.restartPlugin(n)} />}
          <ActionButton label={`Play a ${name} test sound`} onPress={onTest} />
          <Stepper label={`${slot.name} volume`} value={slot.level} min={0} max={100} step={5} format={(v) => `${v} percent`} onChange={onLevel} />
          {info && info.presetCount > 0 && (
            <FlickRow
              label={`${slot.name} preset`}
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
            <Section inner title={`${slot.name}: plugin controls`}>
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
              {info.controls.map((c) => (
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
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: fonts.body, color: colors.text, fontSize: 17, lineHeight: 23, marginVertical: 6 },
});
