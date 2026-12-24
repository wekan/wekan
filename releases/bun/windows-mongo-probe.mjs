import { createServer } from 'node:net';
import { once } from 'node:events';

// Windows Bun can stay silent while the driver retries a refused connection.
// Observe the driver's first hello on a private loopback port instead.
export async function mongoProbe(onHandshake) {
  const sockets = new Set();
  const server = createServer(socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    let prefix = Buffer.alloc(0);
    socket.on('data', chunk => {
      prefix = Buffer.concat([prefix, chunk.subarray(0, 128)]);
      if (prefix.length < 16) return;
      const opcode = prefix.readInt32LE(12);
      if ((opcode === 2004 || opcode === 2013) &&
          /(?:ismaster|hello)\0/i.test(prefix.toString('latin1', 16))) {
        socket.destroy();
        onHandshake();
      } else if (prefix.length >= 128) {
        socket.destroy();
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: server.address().port,
    close() {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}
