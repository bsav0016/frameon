const fs = require('fs');
const path = require('path');
const { APPS, moreFrom } = require('../scripts/moreApps');

test('links to every other site with a few words, and never to FrameOn itself', () => {
  const line = moreFrom('frameon');
  const self = APPS.find((app) => app.key === 'frameon');
  expect(line.startsWith('More from Savidge Apps: ')).toBe(true);
  expect(line).not.toContain(self.url);
  for (const app of APPS.filter((a) => a.key !== 'frameon')) {
    expect(line).toContain(`<a href="${app.url}">${app.name}</a> (${app.text})`);
  }
  expect(line.match(/<a /g)).toHaveLength(APPS.length - 1);
});

test('the list holds the five sites and refuses a site it does not know', () => {
  expect(APPS.map((a) => a.key)).toEqual(['discores', 'mad-minute', 'aft', 'diagonal-duel', 'frameon']);
  expect(() => moreFrom('nope')).toThrow('Unknown site');
});

test('the page builder puts the line in the footer of every page', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'build-site.mjs'), 'utf8');
  expect(source).toContain("moreApps.moreFrom('frameon')");
  expect(source.match(/<footer>/g)).toHaveLength(1); // one shared page template, so every page gets it
});
