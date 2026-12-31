import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActionButton, Note, Section, Stepper, Toggle } from './controls';
import { engine } from './engine';
import { MAX_EFFECTS, PLUGIN_PART_NAMES, PluginChoice, PluginEffect, PluginNews, PluginPart, effectPlace } from './plugins';
import { PluginSound } from './PluginPage';
import { colors, fonts } from './theme';

type Props = {
  part: PluginPart;
  effects: PluginEffect[];
  /** What the plugins have reported, by place. */
  news: Record<number, PluginNews>;
  /** The effects on this device; null while looking. */
  choices: PluginChoice[] | null;
  onAdd: (choice: PluginChoice) => void;
  onRemove: (effect: PluginEffect) => void;
  onSwitch: (effect: PluginEffect, on: boolean) => void;
  onMove: (effect: PluginEffect, to: number) => void;
  onSoundChanged: (effect: PluginEffect) => void;
};

/** The effects a part's plugin passes through, in order: flick to one, and its settings follow. */
export function PluginEffects({ part, effects, news, choices, onAdd, onRemove, onSwitch, onMove, onSoundChanged }: Props) {
  // Kept by the effect's own id, so that it stays the one shown when it is moved. -1 is the place for adding one.
  const [chosen, setChosen] = useState(effects[0]?.id ?? -1);
  const [pick, setPick] = useState(0);
  const canAdd = effects.length < MAX_EFFECTS;
  const found = effects.findIndex((e) => e.id === chosen);
  const at = found >= 0 ? found : canAdd ? effects.length : 0;
  const effect = effects[at];
  const now = effect && news[effectPlace(part, effect.id)];
  const status = effect && now && now.name === effect.name ? now.state : 'loading';
  const text = (i: number) => {
    const e = effects[i];
    return e ? `${e.name}, ${e.on ? 'on' : 'off'}, ${i + 1} of ${effects.length}` : effects.length ? 'add another' : 'none yet, add one';
  };
  const last = choices ? choices.length - 1 : 0;

  return (
    <Section inner title={`${PLUGIN_PART_NAMES[part]}: effects`}>
      <Note>{`The plugin's sound passes through these in order, up to ${MAX_EFFECTS}. They work on a plugin, not on the built-in sound, and are saved with this journey.`}</Note>
      {effects.length > 0 && (
        <Stepper
          label="Effect"
          value={at}
          min={0}
          max={canAdd ? effects.length : effects.length - 1}
          wrap
          format={text}
          onChange={(v) => setChosen(effects[v]?.id ?? -1)}
          hint="Its settings are below. The last place adds another"
        />
      )}
      {effect ? (
        <>
          {status !== 'ready' && (
            <View accessible accessibilityLabel={effect.name} accessibilityValue={{ text: status === 'trouble' ? (now?.message ?? 'not working') : 'loading' }}>
              <Text style={styles.text}>{status === 'trouble' ? (now?.message ?? `${effect.name} is not working.`) : `${effect.name}, loading.`}</Text>
            </View>
          )}
          {status === 'trouble' && <ActionButton label="Restart the plugin" onPress={() => engine.restartPlugin(effectPlace(part, effect.id))} />}
          <Toggle label={effect.name} value={effect.on} onChange={(v) => onSwitch(effect, v)} />
          {effects.length > 1 && (
            <Stepper
              label={`${effect.name} place in the order`}
              value={at + 1}
              min={1}
              max={effects.length}
              format={(v) => `${v} of ${effects.length}`}
              onChange={(v) => onMove(effect, v - 1)}
            />
          )}
          <PluginSound
            key={effect.id}
            place={effectPlace(part, effect.id)}
            name={effect.name}
            news={now}
            ready={status === 'ready'}
            onSoundChanged={() => onSoundChanged(effect)}
          />
          <ActionButton label={`Remove ${effect.name}`} onPress={() => onRemove(effect)} />
        </>
      ) : choices === null ? (
        <Text style={styles.text}>Looking for effects.</Text>
      ) : choices.length === 0 ? (
        <Text style={styles.text}>No effect plugins were found on this device.</Text>
      ) : (
        <Stepper
          label="Add an effect"
          value={Math.min(pick, last)}
          min={0}
          max={last}
          wrap
          bigStep={10}
          format={(v) => `${choices[v].name}${choices[v].makerName ? `, by ${choices[v].makerName}` : ''}, ${v + 1} of ${choices.length}`}
          onChange={setPick}
          onChoose={() => {
            // it takes the lowest id that is free, as addEffect does, and is then the one shown
            let id = 0;
            while (effects.some((e) => e.id === id)) id++;
            setChosen(id);
            onAdd(choices[Math.min(pick, last)]);
          }}
          hint="Swipe up or down to look, then double tap to add the one you hear"
        />
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: fonts.body, color: colors.text, fontSize: 17, lineHeight: 23, marginVertical: 6 },
});
