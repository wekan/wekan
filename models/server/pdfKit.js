import { createRequire } from 'node:module';
import path from 'node:path';

// Release dependencies are under programs/server/npm/node_modules. Node also
// searches the parent node_modules when WeKan runs from a source checkout.
// Load PDFKit natively so it finds its fonts and Unicode trie on both paths.
const requireFromApp = createRequire(path.join(process.cwd(), 'npm', 'package.json'));
export default requireFromApp('pdfkit');
