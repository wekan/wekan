'use strict';

function writeWithBackpressure(res, chunk) {
  return new Promise((resolve, reject) => {
    if (res.destroyed || res.writableEnded) {
      reject(new Error('Export response closed'));
      return;
    }
    if (res.write(chunk)) {
      resolve();
      return;
    }

    let drainTarget = res;
    let listeningForDrain = false;
    const cleanup = () => {
      if (listeningForDrain) {
        drainTarget.removeListener('drain', onDrain);
        listeningForDrain = false;
      }
      res.removeListener('error', onError);
      res.removeListener('close', onClose);
    };
    const onDrain = () => { cleanup(); resolve(); };
    const onError = error => { cleanup(); reject(error); };
    const onClose = () => onError(new Error('Export response closed'));

    try {
      // Compression middleware redirects drain listeners to its compression stream.
      const emitter = res.on('drain', onDrain);
      if (emitter && typeof emitter.removeListener === 'function') drainTarget = emitter;
      listeningForDrain = true;
      res.once('error', onError);
      res.once('close', onClose);
    } catch (error) {
      cleanup();
      reject(error);
      return;
    }

    if (res.destroyed || res.writableEnded) onClose();
  });
}

module.exports = { writeWithBackpressure };
