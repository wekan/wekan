'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { unzipSync } = require('../../../node_modules/fflate');
const { MASS_EXPORT_FORMATS } = require('../../../models/lib/exportAllBoards.js');

test('every bulk format writes both selected boards without skipped entries', async ({ board, user, request }) => {
  test.setTimeout(300000);
  const extra = db.seedBoard({ ownerId: user.id, title: 'Second board', cardTitlesPerList: [['Another card']] });
  try {
    for (const format of MASS_EXPORT_FORMATS) {
      const response = await request.get('/api/export-all-boards/' + format, {
        params: { authToken: user.token, boardIds: [board.boardId, extra.boardId].join(',') },
      });
      expect.soft(response.status(), format).toBe(200);
      if (!response.ok()) continue;
      const files = unzipSync(new Uint8Array(await response.body()));
      if (format === 'excel') {
        expect(Object.keys(files).filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))).toHaveLength(2);
      } else {
        expect.soft(files['skipped.txt'], format).toBeUndefined();
        expect.soft(Object.keys(files), format).toHaveLength(2);
        for (const bytes of Object.values(files)) expect.soft(bytes.length, format).toBeGreaterThan(0);
      }
      await response.dispose();
    }
  } finally {
    db.cleanup({ boardIds: [extra.boardId] });
  }
});
