import { readFile, writeFile } from 'node:fs/promises';
import { allScopes, createCredential, runtimePaths } from './access.js';
import { connectWorkspace } from './client.js';
import { encodePublication, githubPublications, publicationHash } from './publication.js';

const [command, first, second] = process.argv.slice(2);
const usage = `Concresco workspace
  credential NAME owner|read,propose|SCOPE,...
  inspect
  search QUERY
  record ID
  compare PROPOSAL_ID
  create FILE
  revise FILE
  space FILE
  reference FILE
  relate FILE
  calculate FILE
  propose FILE
  decide FILE
  validate FILE
  import FILE
  export FILE
  backup FILE [REVISION]
  share-prepare PROPOSAL FILE
  share-publish FILE APPROVED_SHA256
  share-review PR_NUMBER
  share-import PR_NUMBER [REVISION]`;
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const encode = data => JSON.stringify(data, null, 2) + '\n';

async function main() {
  if (!command || command === '--help') return usage;
  if (command === 'credential') {
    const scopes = second === 'owner' ? allScopes : (second || '').split(',').filter(Boolean);
    return createCredential(runtimePaths().access, first, scopes);
  }
  const app = connectWorkspace(process.env);
  if (command === 'share-prepare') {
    const text = encodePublication(await app.publicArtifact(first));
    await writeFile(second, text, { flag: 'wx', mode: 0o600 });
    return { file: second, digest: publicationHash(text) };
  }
  if (command === 'share-publish') {
    return githubPublications(process.env.CONCRESCO_PUBLIC_REPO).publish(await readFile(first, 'utf8'), second);
  }
  if (command === 'share-review' || command === 'share-import') {
    const publication = await githubPublications(process.env.CONCRESCO_PUBLIC_REPO).read(first);
    if (command === 'share-review') return publication;
    return app.importPublication(second || (await app.snapshot()).revision, publication);
  }
  if (command === 'inspect') {
    const { revision, state, operation } = await app.snapshot();
    return { revision, operation, items: state.items.length, spaces: state.spaces.length, proposals: state.proposals.length };
  }
  if (command === 'search') return app.search(first);
  if (command === 'record') return app.record(first);
  if (command === 'compare') return app.comparison(first);
  if (command === 'validate') return app.migration(await readJson(first));
  const operations = { import: app.import, create: app.createRecord, revise: app.reviseRecord, space: app.createSpace,
    reference: app.reference, relate: app.createRelation, calculate: app.runCalculation, propose: app.propose, decide: app.decide };
  if (Object.hasOwn(operations, command)) {
    const data = await readJson(first);
    const { revision } = await app.snapshot();
    return operations[command](second || revision, data);
  }
  if (command === 'export' || command === 'backup') {
    const snapshot = second ? await app.checkpoint(second) : await app.snapshot();
    await writeFile(first, encode(snapshot.state), { flag: 'wx', mode: 0o600 });
    return { revision: snapshot.revision, file: first };
  }
  throw Error('Unknown command.\n' + usage);
}

try {
  const result = await main();
  console.log(typeof result === 'string' ? result : encode(result).trimEnd());
} catch (error) {
  console.error(error.message, error.details === undefined ? '' : JSON.stringify(error.details));
  process.exitCode = 1;
}
