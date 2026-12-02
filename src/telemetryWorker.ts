/// <reference lib="webworker" />

interface StepRequest {
  count: number;
  batchSize: number;
}

self.onmessage = (evt: MessageEvent<StepRequest>) => {
  const { count, batchSize } = evt.data;
  const indices = new Uint32Array(batchSize);
  const statuses = new Uint8Array(batchSize); // 0=NORMAL, 1=WARN, 2=ALARM
  const temps = new Float32Array(batchSize);
  const vibes = new Float32Array(batchSize);

  for (let k = 0; k < batchSize; k++) {
    const idx = Math.floor(Math.random() * count);
    const roll = Math.random();
    let statusCode = 0;
    let temp = 38 + Math.random() * 14;
    let vibe = 0.3 + Math.random() * 0.4;
    if (roll > 0.965) {
      statusCode = 2;
      temp = 82 + Math.random() * 16;
      vibe = 2.1 + Math.random() * 0.8;
    } else if (roll > 0.89) {
      statusCode = 1;
      temp = 65 + Math.random() * 14;
      vibe = 1.1 + Math.random() * 0.5;
    }
    indices[k] = idx;
    statuses[k] = statusCode;
    temps[k] = Math.round(temp * 10) / 10;
    vibes[k] = Math.round(vibe * 100) / 100;
  }

  self.postMessage(
    { indices, statuses, temps, vibes },
    [indices.buffer, statuses.buffer, temps.buffer, vibes.buffer]
  );
};
