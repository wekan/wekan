'use strict';

const { writeCompoundFile } = require('./outlookMsgFixture.cjs');

const drawing = (...entities) => Buffer.from(['0', 'SECTION', '2', 'ENTITIES',
  ...entities.flat(), '0', 'ENDSEC', '0', 'EOF', ''].join('\r\n'));

function sampleDxf() {
  const rectangle = [0, 'LWPOLYLINE', 90, 4, 70, 1, 10, 0, 20, 0,
    10, 100, 20, 0, 10, 100, 20, 50, 10, 0, 20, 50];
  const hole = x => [0, 'CIRCLE', 10, x, 20, 25, 40, 8];
  return drawing(rectangle, hole(25), hole(75));
}

function sampleDoc({ encrypted = false } = {}) {
  const word = Buffer.alloc(8192);
  const text = Buffer.from('Workshop order\rPart 100', 'utf16le');
  word.writeUInt16LE(0xa5ec, 0);
  word.writeUInt16LE(0x00c1, 2);
  word.writeUInt16LE(0x0200 | (encrypted ? 0x0100 : 0), 10);
  word.writeUInt16LE(14, 32);
  word.writeUInt16LE(22, 62);
  word.writeUInt32LE(text.length / 2, 76);
  word.writeUInt16LE(93, 152);
  word.writeUInt32LE(21, 0x1a6);
  text.copy(word, 4096);
  const table = Buffer.alloc(21);
  table[0] = 2;
  table.writeUInt32LE(16, 1);
  table.writeUInt32LE(text.length / 2, 9);
  table.writeUInt32LE(4096, 15);
  return Buffer.from(writeCompoundFile({ WordDocument: word, '1Table': table }));
}

function biffRecord(type, body = Buffer.alloc(0)) {
  const header = Buffer.alloc(4);
  header.writeUInt16LE(type);
  header.writeUInt16LE(body.length, 2);
  return Buffer.concat([header, body]);
}

function biffBof(type) {
  const body = Buffer.alloc(16);
  body.writeUInt16LE(0x0600);
  body.writeUInt16LE(type, 2);
  return biffRecord(0x0809, body);
}

function sampleXls({ encrypted = false } = {}) {
  const descriptor = Buffer.alloc(13);
  descriptor[6] = 5;
  descriptor.write('Order', 8);
  const header = Buffer.alloc(11);
  header.writeUInt32LE(1, 0);
  header.writeUInt32LE(1, 4);
  header.writeUInt16LE(10, 8);
  const globals = () => [
    biffBof(5), ...(encrypted ? [biffRecord(0x002f, Buffer.alloc(4))] : []),
    biffRecord(0x0085, descriptor), biffRecord(0x00fc, Buffer.concat([header, Buffer.from('Part ')])),
    biffRecord(0x003c, Buffer.concat([Buffer.from([1]), Buffer.from('Å-100', 'utf16le')])),
    biffRecord(0x000a),
  ];
  descriptor.writeUInt32LE(globals().reduce((length, record) => length + record.length, 0));
  const quantity = Buffer.alloc(10);
  quantity.writeUInt16LE(1, 2);
  quantity.writeInt32LE((42 << 2) | 2, 6);
  const workbook = Buffer.concat([
    ...globals(), biffBof(0x10), biffRecord(0x00fd, Buffer.alloc(10)),
    biffRecord(0x027e, quantity), biffRecord(0x000a),
  ]);
  return Buffer.from(writeCompoundFile({ Workbook: workbook }));
}

function pptRecord(type, body, version = 0, instance = 0) {
  const header = Buffer.alloc(8);
  header.writeUInt16LE((instance << 4) | version);
  header.writeUInt16LE(type, 2);
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

function samplePpt() {
  const persist = id => {
    const body = Buffer.alloc(20);
    body.writeUInt32LE(id);
    return pptRecord(1011, body);
  };
  const text = value => pptRecord(4000, Buffer.from(value, 'utf16le'));
  const list = pptRecord(4080, Buffer.concat([
    persist(2), text('First slide'), persist(3), text('Second slide'),
  ]), 15);
  const document = pptRecord(1000, list, 15);
  const shapeText = pptRecord(0xf00d, text('Workshop'), 0);
  const slide = pptRecord(1006, shapeText, 15);
  const directory = Buffer.alloc(12);
  directory.writeUInt32LE((2 << 20) | 1);
  directory.writeUInt32LE(document.length, 8);
  const persistDirectory = pptRecord(6002, directory);
  const edit = Buffer.alloc(28);
  edit.writeUInt32LE(document.length + slide.length, 12);
  edit.writeUInt32LE(1, 16);
  const currentUser = Buffer.alloc(24);
  currentUser.writeUInt32LE(0xe391c05f, 4);
  currentUser.writeUInt32LE(document.length + slide.length + persistDirectory.length, 8);
  return Buffer.from(writeCompoundFile({
    'Current User': pptRecord(4086, currentUser),
    'PowerPoint Document': Buffer.concat([document, slide, persistDirectory, pptRecord(4085, edit)]),
  }));
}

module.exports = { drawing, sampleDxf, sampleDoc, sampleXls, samplePpt };
