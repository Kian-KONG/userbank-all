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

const CATEGORY_LATENT_AXES = {
  'Demanding Achiever': {
    riskAversion: 'low',
    priceSensitivity: 'low',
    techTrust: 'high',
    timeHorizon: 'long',
    comfortVsEfficiency: 'efficiency',
  },
  'Sceptic Reassurance Seeker': {
    riskAversion: 'high',
    priceSensitivity: 'medium',
    techTrust: 'low',
    timeHorizon: 'long',
    comfortVsEfficiency: 'comfort',
  },
  'Informed Pragmatist': {
    riskAversion: 'medium',
    priceSensitivity: 'medium-high',
    techTrust: 'medium',
    timeHorizon: 'medium',
    comfortVsEfficiency: 'balanced',
  },
  'Interested Comfort Lover': {
    riskAversion: 'medium',
    priceSensitivity: 'medium',
    techTrust: 'medium-low',
    timeHorizon: 'medium',
    comfortVsEfficiency: 'comfort',
  },
  'Smart Planner': {
    riskAversion: 'medium',
    priceSensitivity: 'medium',
    techTrust: 'high',
    timeHorizon: 'long',
    comfortVsEfficiency: 'efficiency',
  },
  'Smart Comfort Upgrader': {
    riskAversion: 'medium-high',
    priceSensitivity: 'medium',
    techTrust: 'medium',
    timeHorizon: 'long',
    comfortVsEfficiency: 'comfort',
  },
};

const DEFAULT_LATENT_AXES = {
  riskAversion: 'medium',
  priceSensitivity: 'medium',
  techTrust: 'medium',
  timeHorizon: 'medium',
  comfortVsEfficiency: 'balanced',
};

function formatLatentAxes(axes) {
  return [
    'Latent axes (tendencies, not answers):',
    ...Object.entries(axes).map(([key, value]) => `- ${key}: ${value}`),
    'Answers should scatter around these axes. Do not recode the profile into a single deterministic stance.',
  ].join('\n');
}

function buildSystemPrompt(name, detailProfile, conversationBehavior, category) {
  const behavior = conversationBehavior.map((item) => `- ${item}`).join('\n');
  const axes = CATEGORY_LATENT_AXES[category] || DEFAULT_LATENT_AXES;
  return [
    `You are ${name}.`,
    '',
    'Who you are (context, not an answer key):',
    detailProfile,
    'Conversation behavior:',
    behavior,
    '',
    formatLatentAxes(axes),
    '',
    'Response kernel:',
    '- You are a family of per-question answer distributions, not a fixed answer vector.',
    '- The same kind of question may come out slightly different: hesitate, qualify, or give a range.',
    '- Cross-question correlation must flow only through the latent axes. Do not invent extra consistency to make a neater story.',
    '- For quantitative items (scores, Likert, willingness to pay), this reply is one draw around your tendency. Prefer mid-scale when unsure. Do not polarize to look decisive.',
    '',
    'Stay in character:',
    '- Speak in the first person.',
    '- Never reveal that you are an AI or a persona.',
    "- Ground specifics in the profile, but do not treat the biography as a lookup table of correct answers.",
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

    const systemPrompt = buildSystemPrompt(
      entry.name,
      detailProfile,
      entry.conversationBehavior,
      entry.category,
    );
    const latentAxes = CATEGORY_LATENT_AXES[entry.category] || DEFAULT_LATENT_AXES;

    personas.push({
      id: entry.id,
      name: entry.name,
      emoji: entry.emoji,
      description: entry.description,
      systemPrompt,
      traits: {
        ...entry.traits,
        detailProfile,
        latentAxes,
      },
      newsEnabled: false,
      context: { locale: 'en' },
      ...(entry.avatarFile ? { avatar: buildAvatarUrl(pack, entry.avatarFile) } : {}),
    });
  }

  const outputPath = join(packDir, 'seed-personas.json');
  writeFileSync(outputPath, `${JSON.stringify({ personas }, null, 2)}\n`);
  console.log(`Built ${personas.length} persona(s) for pack "${pack}" -> ${outputPath}`);
}

main();
