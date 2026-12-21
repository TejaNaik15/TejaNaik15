import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const here = new URL('./', import.meta.url);
const { username } = JSON.parse(await readFile(new URL('config.json', here)));
const token = process.env.GITHUB_TOKEN;
if (!token) { console.log('No GITHUB_TOKEN set. Skipping fetch.'); process.exit(0); }

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'user-agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data;
}

const { user } = await gql(`query($login:String!){ user(login:$login){
  avatarUrl(size:600) followers{totalCount} pullRequests{totalCount} issues{totalCount}
  contributionsCollection{ totalCommitContributions
    contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount contributionLevel } } } }
}}`, { login: username });

let after = null, repos = 0, stars = 0;
const languages = {};
do {
  const { user: u } = await gql(`query($login:String!,$after:String){ user(login:$login){
    repositories(first:100, after:$after, ownerAffiliations:OWNER, isFork:false, privacy:PUBLIC){
      totalCount pageInfo{hasNextPage endCursor}
      nodes{ stargazerCount languages(first:20){ edges{ size node{name} } } } } } }`, { login: username, after });
  const page = u.repositories;
  repos = page.totalCount;
  for (const r of page.nodes) {
    stars += r.stargazerCount;
    for (const e of r.languages.edges) languages[e.node.name] = (languages[e.node.name] ?? 0) + e.size;
  }
  after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
} while (after);

const levels = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const cc = user.contributionsCollection;
const data = {
  commits: cc.totalCommitContributions, prs: user.pullRequests.totalCount, issues: user.issues.totalCount,
  stars, repos, followers: user.followers.totalCount, languages,
  total: cc.contributionCalendar.totalContributions,
  days: cc.contributionCalendar.weeks.flatMap(w => w.contributionDays)
    .map(d => ({ date: d.date, count: d.contributionCount, level: levels[d.contributionLevel] })),
};
const dir = new URL('data/', here);
await mkdir(dir, { recursive: true });
await writeFile(new URL('github.json', dir), JSON.stringify(data));
try {
  const img = await fetch(user.avatarUrl);
  if (img.ok) await writeFile(new URL('avatar', dir), Buffer.from(await img.arrayBuffer()));
} catch { console.log('Avatar download failed, continuing.'); }
console.log(`Saved ${fileURLToPath(new URL('github.json', dir))}`);
