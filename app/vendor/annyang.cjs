"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/annyang.ts
var annyang_exports = {};
__export(annyang_exports, {
  abort: () => abort,
  addCallback: () => addCallback,
  addCommands: () => addCommands,
  debug: () => debug,
  default: () => annyang_default,
  getSpeechRecognizer: () => getSpeechRecognizer,
  getState: () => getState,
  init: () => initDeprecated,
  isListening: () => isListening,
  isSpeechRecognitionSupported: () => isSpeechRecognitionSupported,
  pause: () => pause,
  removeCallback: () => removeCallback,
  removeCommands: () => removeCommands,
  resume: () => resume,
  setLanguage: () => setLanguage,
  start: () => start,
  trigger: () => trigger
});
module.exports = __toCommonJS(annyang_exports);
var MIN_RESTART_INTERVAL_MS = 1e3;
var RESTART_WARNING_INTERVAL = 10;
var recognition;
var listening = false;
var autoRestart = true;
var restartTimer;
var debugState = false;
var debugStyle = "font-weight: bold; color: #00f;";
var commandsList = /* @__PURE__ */ new Map();
var callbacks = /* @__PURE__ */ new Map([
  ["start", []],
  ["error", []],
  ["end", []],
  ["soundstart", []],
  ["result", []],
  ["resultMatch", []],
  ["resultNoMatch", []],
  ["errorNetwork", []],
  ["errorPermissionBlocked", []],
  ["errorPermissionDenied", []]
]);
var lastStartedAt = 0;
var autoRestartCount = 0;
var pauseListening = false;
var cancelRestart = () => {
  if (restartTimer !== void 0) {
    clearTimeout(restartTimer);
    restartTimer = void 0;
  }
};
var optionalParam = /\s*\((.*?)\)\s*/g;
var optionalRegex = /(\(\?:[^)]+\))\?/g;
var namedParam = /(\(\?)?:\w+/g;
var splatParam = /\*\w+/g;
var escapeRegExp = /[{}[\]+?.\\^$|]/g;
var commandToRegExp = (command) => {
  const parts = command.split(/([:*]\w+)/);
  const last = parts.length - 1;
  const ending = parts[last].replace(/[.!?]+$/, "");
  const literalEnding = /\S/.test(ending) && (last === 0 || !ending.trimEnd().endsWith(")"));
  if (literalEnding) parts[last] = ending;
  const parsedCommand = parts.map(
    (part, index) => index % 2 ? part : part.replace(escapeRegExp, "\\$&").replace(/([\p{L}\p{N}]),?(?=\s+[\p{L}\p{N}])/gu, "$1,?")
  ).join("").replace(optionalParam, "(?:$1)?").replace(namedParam, (match, optional) => {
    return optional ? match : "([^\\s]+)";
  }).replace(splatParam, "(.*?)").replace(optionalRegex, "\\s*$1?\\s*");
  return new RegExp(`^${parsedCommand}${literalEnding ? "[.!?]*" : ""}$`, "iu");
};
var getSpeechRecognition = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
var isInitialized = () => {
  return recognition !== void 0;
};
var logMessage = (text, extraParameters) => {
  if (debugState) {
    if (text.indexOf("%c") === -1 && !extraParameters) {
      console.log(text);
    } else {
      console.log(text, extraParameters || debugStyle);
    }
  }
};
var registerCommand = (command, callback, originalPhrase) => {
  commandsList.set(originalPhrase, { command, callback });
  logMessage(`Command successfully loaded: %c${originalPhrase}`, debugStyle);
};
var invokeCallbacks = (callbacksArr = [], ...args) => {
  callbacksArr.slice().forEach((cb) => {
    cb.callback.apply(cb.context, args);
  });
};
var init = () => {
  if (!getSpeechRecognition()) {
    return;
  }
  if (recognition && recognition.abort) {
    recognition.abort();
  }
  recognition = new (getSpeechRecognition())();
  recognition.maxAlternatives = 5;
  recognition.continuous = globalThis.location.protocol === "http:";
  recognition.lang = "en-US";
  recognition.onstart = () => {
    listening = true;
    invokeCallbacks(callbacks.get("start"));
  };
  recognition.onsoundstart = () => {
    invokeCallbacks(callbacks.get("soundstart"));
  };
  recognition.onerror = (event) => {
    invokeCallbacks(callbacks.get("error"), event);
    switch (event.error) {
      case "network":
        invokeCallbacks(callbacks.get("errorNetwork"), event);
        break;
      case "not-allowed":
      case "service-not-allowed":
        autoRestart = false;
        if ((/* @__PURE__ */ new Date()).getTime() - lastStartedAt < 200) {
          invokeCallbacks(callbacks.get("errorPermissionBlocked"), event);
        } else {
          invokeCallbacks(callbacks.get("errorPermissionDenied"), event);
        }
        break;
      default:
        break;
    }
  };
  recognition.onend = () => {
    listening = false;
    invokeCallbacks(callbacks.get("end"));
    if (autoRestart) {
      const timeSinceLastStart = (/* @__PURE__ */ new Date()).getTime() - lastStartedAt;
      autoRestartCount += 1;
      if (autoRestartCount % RESTART_WARNING_INTERVAL === 0) {
        logMessage(
          "Speech Recognition is repeatedly stopping and starting. See http://is.gd/annyang_restarts for tips."
        );
      }
      if (timeSinceLastStart < MIN_RESTART_INTERVAL_MS) {
        cancelRestart();
        restartTimer = setTimeout(() => {
          restartTimer = void 0;
          if (autoRestart) start({ paused: pauseListening });
        }, MIN_RESTART_INTERVAL_MS - timeSinceLastStart);
      } else {
        start({ paused: pauseListening });
      }
    }
  };
  recognition.onresult = (event) => {
    if (pauseListening) {
      logMessage("Speech heard, but annyang is paused");
      return;
    }
    const SpeechRecognitionResults = event.results[event.resultIndex];
    const results = Array.from(SpeechRecognitionResults, (result) => result.transcript);
    parseResults(results);
  };
};
var initIfNeeded = () => {
  if (!isInitialized()) {
    init();
  }
};
var parseResults = (recognitionResults) => {
  invokeCallbacks(callbacks.get("result"), recognitionResults);
  for (const rawText of recognitionResults) {
    logMessage(`Speech recognized: %c${rawText.trim()}`, debugStyle);
  }
  for (const rawText of recognitionResults) {
    const commandText = rawText.trim();
    for (const [originalPhrase, currentCommand] of commandsList) {
      const matchedCommand = currentCommand.command.exec(commandText);
      if (matchedCommand) {
        const parameters = matchedCommand.slice(1);
        logMessage(`command matched: %c${originalPhrase}`, debugStyle);
        if (parameters.length) {
          logMessage("with parameters", parameters);
        }
        currentCommand.callback(...parameters);
        invokeCallbacks(callbacks.get("resultMatch"), commandText, originalPhrase, recognitionResults);
        return;
      }
    }
  }
  invokeCallbacks(callbacks.get("resultNoMatch"), recognitionResults);
};
var isSpeechRecognitionSupported = () => !!getSpeechRecognition();
var addCommands = (commands, resetCommands = false) => {
  if (resetCommands) {
    commandsList.clear();
  }
  for (const phrase of Object.keys(commands)) {
    const cb = commands[phrase];
    if (typeof cb === "function") {
      registerCommand(commandToRegExp(phrase), cb, phrase);
    } else if (typeof cb === "object" && cb.regexp instanceof RegExp) {
      registerCommand(new RegExp(cb.regexp.source, "i"), cb.callback, phrase);
    } else {
      logMessage(`Can not register command: %c${phrase}`, debugStyle);
    }
  }
};
var removeCommands = (commandsToRemove) => {
  if (commandsToRemove === void 0) {
    commandsList.clear();
  } else {
    const commandsToRemoveArray = Array.isArray(commandsToRemove) ? commandsToRemove : [commandsToRemove];
    commandsToRemoveArray.forEach((command) => commandsList.delete(command));
  }
};
var start = (options = {}) => {
  cancelRestart();
  if (!isSpeechRecognitionSupported()) {
    return;
  }
  initIfNeeded();
  pauseListening = !!options.paused;
  if (options.autoRestart !== void 0) {
    autoRestart = !!options.autoRestart;
  } else {
    autoRestart = true;
  }
  if (options.continuous !== void 0) {
    recognition.continuous = !!options.continuous;
  }
  lastStartedAt = (/* @__PURE__ */ new Date()).getTime();
  try {
    recognition.start();
  } catch (e) {
    logMessage(e instanceof Error ? e.message : String(e));
  }
};
var abort = () => {
  autoRestart = false;
  cancelRestart();
  autoRestartCount = 0;
  if (isInitialized()) {
    recognition.abort();
  }
};
var pause = () => {
  pauseListening = true;
};
var resume = () => {
  start();
};
var addCallback = (type, callback, context = void 0) => {
  const callbacksOfType = callbacks.get(type);
  if (typeof callback === "function" && callbacksOfType) {
    const entry = {
      callback,
      context
    };
    callbacksOfType.push(entry);
    return () => {
      const arr = callbacks.get(type);
      if (arr) {
        const idx = arr.indexOf(entry);
        if (idx !== -1) arr.splice(idx, 1);
      }
    };
  }
  return () => {
  };
};
var removeCallback = (type, callback) => {
  callbacks.forEach((callbacksArray, callbackType) => {
    if (type === void 0 || type === callbackType) {
      if (callback === void 0) {
        callbacks.get(callbackType).length = 0;
      } else {
        callbacks.set(
          callbackType,
          callbacksArray.filter((cb) => cb.callback !== callback)
        );
      }
    }
  });
};
var isListening = () => {
  return listening && !pauseListening;
};
var getState = () => {
  if (!listening) return "idle";
  if (pauseListening) return "paused";
  return "listening";
};
var setLanguage = (language) => {
  if (!isSpeechRecognitionSupported()) {
    return;
  }
  initIfNeeded();
  recognition.lang = language;
};
var debug = (newState = true) => {
  debugState = !!newState;
};
var trigger = (sentences = []) => {
  parseResults(Array.isArray(sentences) ? sentences : [sentences]);
};
var getSpeechRecognizer = () => {
  return recognition;
};
var initDeprecated = () => {
  console.warn(
    "annyang.init() is deprecated and no longer needed. annyang initializes automatically on start() or addCommands(). Remove this call."
  );
};
var annyang = {
  isSpeechRecognitionSupported,
  addCommands,
  removeCommands,
  start,
  abort,
  pause,
  resume,
  addCallback,
  removeCallback,
  isListening,
  setLanguage,
  trigger,
  debug,
  getSpeechRecognizer,
  getState,
  init: initDeprecated,
  get state() {
    return getState();
  }
};
var annyang_default = annyang;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  abort,
  addCallback,
  addCommands,
  debug,
  getSpeechRecognizer,
  getState,
  init,
  isListening,
  isSpeechRecognitionSupported,
  pause,
  removeCallback,
  removeCommands,
  resume,
  setLanguage,
  start,
  trigger
});
//# sourceMappingURL=annyang.cjs.map