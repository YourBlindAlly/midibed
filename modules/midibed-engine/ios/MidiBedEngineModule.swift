import ExpoModulesCore

/// Bridge between the JS UI and the native MIDI engine. JS owns the settings
/// and sends them whole as a JSON string; all musical timing happens natively.
public class MidiBedEngineModule: Module {
  private let engine = MidiBedEngine()

  public func definition() -> ModuleDefinition {
    Name("MidiBedEngine")

    Events("onBeat", "onMotion", "onScene", "onMidiIn", "onEnding", "onEnded", "onRecording", "onMidiDevice", "onChordHold", "onPlugin")

    // The screen-wide container that receives VoiceOver's three-finger page swipe.
    View(MidiBedPagerView.self) {
      Events("onPage", "onMagicTap", "onKey")
    }

    OnCreate {
      self.engine.onBeat = { [weak self] bar, beat in
        let body: [String: Any?] = ["bar": bar, "beat": beat]
        self?.sendEvent("onBeat", body)
      }
      self.engine.onMotion = { [weak self] body in
        self?.sendEvent("onMotion", body)
      }
      self.engine.onScene = { [weak self] body in
        self?.sendEvent("onScene", body)
      }
      self.engine.onMidiIn = { [weak self] body in
        self?.sendEvent("onMidiIn", body)
      }
      self.engine.onEnding = { [weak self] body in
        self?.sendEvent("onEnding", body)
      }
      self.engine.onEnded = { [weak self] in
        self?.sendEvent("onEnded", [:])
      }
      self.engine.onRecording = { [weak self] body in
        self?.sendEvent("onRecording", body)
      }
      self.engine.onMidiDevice = { [weak self] body in
        self?.sendEvent("onMidiDevice", body)
      }
      self.engine.onChordHold = { [weak self] body in
        self?.sendEvent("onChordHold", body)
      }
      self.engine.rack.onNews = { [weak self] body in
        self?.sendEvent("onPlugin", body)
      }
    }

    // Plugins (PluginRack.swift). Everything about them happens on the main queue.
    AsyncFunction("findPlugins") { (promise: Promise) in
      PluginRack.find { promise.resolve($0) }
    }

    AsyncFunction("findEffects") { (promise: Promise) in
      PluginRack.findEffects { promise.resolve($0) }
    }

    Function("setPlugins") { (json: String) in
      self.engine.setPlugins(json: json)
    }

    Function("setPluginLevel") { (part: Int, level: Double) in
      DispatchQueue.main.async { self.engine.rack.setLevel(part, Float(level)) }
    }

    Function("sendPluginControl") { (part: Int, number: Int, value: Int) in
      self.engine.sendPluginControl(part: part, number: number, value: value)
    }

    Function("restartPlugin") { (part: Int) in
      DispatchQueue.main.async { self.engine.rack.restart(part) }
    }

    AsyncFunction("pluginInfo") { (part: Int, from: Int, count: Int) -> [String: Any] in
      return self.engine.rack.info(part, from: from, count: count)
    }.runOnQueue(.main)

    AsyncFunction("stepPluginPreset") { (part: Int, by: Int) -> String in
      return self.engine.rack.stepPreset(part, by)
    }.runOnQueue(.main)

    AsyncFunction("stepPluginControl") { (part: Int, id: String, by: Int) -> String in
      return self.engine.rack.stepControl(part, id, by)
    }.runOnQueue(.main)

    AsyncFunction("takePluginSound") { (part: Int) -> [String: String]? in
      return self.engine.rack.takeSound(part)
    }.runOnQueue(.main)

    Function("setDrumVoices") { (json: String) in
      self.engine.setDrumVoices(json: json)
    }

    Function("setPacks") { (json: String) in
      self.engine.setPacks(json: json)
    }

    Function("playPackTransitionNow") { (group: Int, level: Double) in
      self.engine.playPackTransitionNow(group: group, level: level)
    }

    // Length, sample rate and channels of an audio file (for the loop library); nil if it cannot be read.
    Function("previewLoop") { (path: String, seconds: Double, level: Double) in
      self.engine.previewLoop(path: path, seconds: seconds, level: level)
    }

    Function("stopPreview") {
      self.engine.stopPreview()
    }

    AsyncFunction("probeLoop") { (path: String) -> [String: Any]? in
      return MidiBedEngine.probeLoop(path: path)
    }

    Function("midiDevices") { () -> [String] in
      return self.engine.midiDeviceNames()
    }

    Function("setNetwork") { (json: String) in
      self.engine.setNetwork(json: json)
    }

    Function("sendReaperSignal") { (start: Bool) in
      self.engine.sendReaperSignalNow(start: start)
    }

    Function("networkInfo") { () -> [String: Any] in
      return self.engine.networkInfo()
    }

    Function("startRecording") {
      self.engine.startRecording()
    }

    Function("stopRecording") {
      self.engine.stopRecording()
    }

    Function("setOutputMode") { (mode: Int) in
      self.engine.setOutputMode(mode: mode)
    }

    Function("setFilter") { (json: String) in
      self.engine.setFilter(json: json)
    }

    Function("requestEnd") { (json: String) in
      self.engine.requestEnd(json: json)
    }

    Function("setBassVoice") { (json: String) in
      self.engine.setBassVoice(json: json)
    }

    Function("setFX") { (json: String) in
      self.engine.setFX(json: json)
    }

    Function("setFMVoice") { (json: String) in
      self.engine.setFMVoice(json: json)
    }

    Function("setFMLayer") { (json: String) in
      self.engine.setFMLayer(json: json)
    }

    Function("setKeysVoice") { (json: String) in
      self.engine.setKeysVoice(json: json)
    }

    Function("setPadVoice") { (json: String) in
      self.engine.setPadVoice(json: json)
    }

    Function("setChordHold") { (on: Bool) in
      self.engine.setChordHold(on)
    }

    Function("setChordLead") { (ms: Double) in
      self.engine.setChordLead(ms: ms)
    }

    Function("setBassLead") { (ms: Double) in
      self.engine.setBassLead(ms: ms)
    }

    Function("setScenes") { (json: String) in
      self.engine.setScenes(json: json)
    }

    Function("start") { () in
      self.engine.start()
    }

    Function("stop") { () in
      self.engine.stop()
    }

    Function("panic") { () in
      self.engine.panic()
    }

    Function("playFill") { () in
      self.engine.playFill()
    }

    // Which build is running, as the install page shows it: the version and the build number (the same number the
    // crash reports and the bucket install page use).
    Function("buildInfo") { () -> String in
      let info = Bundle.main.infoDictionary
      let version = info?["CFBundleShortVersionString"] as? String ?? "unknown"
      let build = info?["CFBundleVersion"] as? String ?? "unknown"
      return "version \(version), build \(build)"
    }

    Function("rememberFocus") { () in
      DispatchQueue.main.async { MidiBedPagerView.rememberFocus() }
    }

    Function("refreshAccessibility") { (quiet: Bool) in
      DispatchQueue.main.async { MidiBedPagerView.refreshAccessibility(quiet: quiet) }
    }

    // Give keyboard focus back to the key-catching view after a text field has had it.
    Function("reclaimKeyFocus") { () in
      DispatchQueue.main.async { MidiBedPagerView.current?.reclaimFirstResponder() }
    }

    Function("applyConfig") { (json: String, queued: Bool) in
      self.engine.applyConfig(json: json, queued: queued)
    }

    Function("sendControlChange") { (channel: Int, cc: Int, value: Int, loops: Bool) in
      self.engine.sendControlChange(channel: channel, cc: cc, value: value, loops: loops)
    }

    Function("setSynthLevel") { (channel: Int, value: Int) in
      self.engine.setSynthLevel(channel: channel, value: value)
    }

    Function("sendNote") { (channel: Int, note: Int, velocity: Int, durationMs: Int, part: Int) in
      self.engine.sendNote(channel: channel, note: note, velocity: velocity, durationMs: durationMs, part: part)
    }

    Function("playTransitionNow") { (shape: Int, color: Int, beats: Double, level: Double) in
      self.engine.playTransitionNow(shape: shape, color: color, beats: beats, level: level)
    }

    Function("sendProgramChange") { (channel: Int, program: Int, bankMSB: Int, bankLSB: Int, loops: Bool) in
      self.engine.sendProgramChange(channel: channel, program: program, bankMSB: bankMSB, bankLSB: bankLSB, loops: loops)
    }

    Function("getStatus") { () -> [String: Any] in
      return self.engine.status()
    }
  }
}
