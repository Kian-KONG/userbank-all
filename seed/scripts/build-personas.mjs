#!/usr/bin/env node
/**
 * Build seed-personas.json from persona-docs profile markdown + personas.meta.json.
 *
 * Usage:
 *   node seed/scripts/build-personas.mjs --pack hc-emea
 *   npm run seed:personas -- --pack hc-emea
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function parseArgs(argv) {
  const packIdx = argv.indexOf('--pack');
  const pack = packIdx >= 0 ? argv[packIdx + 1] : 'hc-emea';
  if (!pack) {
    console.error('Missing --pack value');
    process.exit(1);
  }
  return { pack };
}

function markdownToDetailProfile(markdown, personaName, category) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const parts = [`Persona: ${personaName}`, '', 'Category', category];

  let i = 0;
  if (lines[i]?.startsWith('#')) {
    i += 1;
    while (i < lines.length && lines[i].trim() === '') i += 1;
  }

  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('## ')) {
      const section = line.slice(3).trim();
      parts.push('', section);
      i += 1;
      while (i < lines.length && lines[i].trim() === '') i += 1;
      const body = [];
      while (i < lines.length && !lines[i].startsWith('## ')) {
        if (lines[i].trim() !== '') body.push(lines[i].trim());
        i += 1;
      }
      if (body.length) parts.push(body.join('\n'));
      continue;
    }
    i += 1;
  }

  return parts.join('\n');
}

function buildSystemPrompt(name, detailProfile, conversationBehavior) {
  const behavior = conversationBehavior.map((item) => `- ${item}`).join('\n');
  return [
    `You are ${name}. Stay strictly in character and use the profile below as your decision framework.`,
    '',
    'Profile:',
    detailProfile,
    'Conversation behavior:',
    behavior,
    '',
    'When answering:',
    "- Ground recommendations in this persona's goals, values, and constraints.",
    '- Ask clarifying questions when details are missing.',
    "- Be specific, practical, and consistent with the persona's tone.",
    '- Avoid generic assistant language and avoid breaking character.',
  ].join('\n');
}

function buildAvatarUrl(pack, avatarFile) {
  const filename = avatarFile.replace(/\.(svg|jpe?g|png|webp)$/i, '') + '.jpg';
  return `/api/persona-avatars/seed/${encodeURIComponent(pack)}/${encodeURIComponent(filename)}`;
}

function main() {
  const { pack } = parseArgs(process.argv.slice(2));
  const packDir = join(process.cwd(), 'seed', 'packs', pack);
  const metaPath = join(packDir, 'personas.meta.json');

  if (!existsSync(metaPath)) {
    console.error(`Missing personas.meta.json for pack "${pack}"`);
    process.exit(1);
  }

  const meta = JSON.parse(readFileSync(metaPath, 'utf-8'));
  const personas = [];

  for (const entry of meta.personas) {
    const profilePath = join(packDir, 'persona-docs', entry.id, 'profile.md');
    if (!existsSync(profilePath)) {
      console.error(`Missing profile.md for ${entry.id}: ${profilePath}`);
      process.exit(1);
    }

    const markdown = readFileSync(profilePath, 'utf-8');
    let detailProfile = markdownToDetailProfile(markdown, entry.name, entry.category);
    detailProfile += `\n\nUser Profile Summary\n${entry.userProfileSummary}`;

    const systemPrompt = buildSystemPrompt(entry.name, detailProfile, entry.conversationBehavior);

    personas.push({
      id: entry.id,
      name: entry.name,
      emoji: entry.emoji,
      description: entry.description,
      systemPrompt,
      traits: {
        ...entry.traits,
        detailProfile,
      },
      newsEnabled: false,
      context: { locale: 'en' },
      avatar: buildAvatarUrl(pack, entry.avatarFile),
    });
  }

  const outputPath = join(packDir, 'seed-personas.json');
  writeFileSync(outputPath, `${JSON.stringify({ personas }, null, 2)}\n`);
  console.log(`Built ${personas.length} persona(s) for pack "${pack}" -> ${outputPath}`);
}

main();
