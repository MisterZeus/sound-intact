// Hands over the microphone's samples as they come. Used by record() in player.js.
registerProcessor("mic", class extends AudioWorkletProcessor {
  process([input]) {
    if (input[0]) this.port.postMessage(input[0].slice());
    return true;
  }
});
