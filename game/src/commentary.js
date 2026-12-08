// Live commentary lines. The match engine fires named events; this file
// turns them into broadcast-style text for the commentary bar and the
// big event banners. {name} and {team} are filled by the caller.

const LINES = {
  kickoff: [
    'We are under way! {team} to get us started.',
    'The whistle goes — {team} kick off under the lights!',
    'And we are off! A huge night for {team}.',
  ],
  goal: [
    'GOAL! {name} buries it for {team}! The crowd goes wild!',
    'It is in! {name} finishes in style for {team}!',
    'GOAL for {team}! {name} makes no mistake!',
    'What a strike from {name}! {team} celebrate!',
  ],
  goldenGoal: [
    'GOLDEN GOAL! {name} unleashes the Golden Shot — unstoppable!',
    'The Golden Boot strikes! {name} scores a thunderbolt!',
  ],
  save: [
    'Saved! {name} stands tall and keeps it out!',
    'What a stop from {name}! Fingertips to it!',
    '{name} reads it all the way — brilliant save!',
  ],
  post: [
    'Off the post! So close for {team}!',
    'Woodwork! {team} cannot believe it!',
  ],
  tackle: [
    'Crunching tackle from {name}! The ball is won back.',
    '{name} steps in and steals it cleanly!',
    'Superb defending by {name}!',
  ],
  passStreak: [
    '{team} are stroking it around beautifully now.',
    'Lovely passing move from {team} — the crowd loves it.',
  ],
  goldenReady: [
    'The Golden Boot meter is full — {team} have a Golden Shot loaded!',
    'Golden Shot ready for {team}! The keeper is nervous now.',
  ],
  throwIn: ['Throw-in to {team}.', 'Out of play — {team} throw.'],
  corner: ['Corner to {team}! Danger in the box.', 'It is a corner — {team} load the area.'],
  goalKick: ['Goal kick. {name} will restart play.', 'Behind for a goal kick to {team}.'],
  shotWide: ['Wide! {name} drags it past the post.', 'Just past the upright from {name}!'],
  counter: ['{team} break at pace — this is a counter-attack!', 'Numbers forward for {team} on the break!'],
  fulltime: [
    'Full time! {team} take the spoils tonight.',
    'The final whistle — {team} are winners!',
  ],
  draw: ['Full time, and nothing can separate them. Penalties will decide it!'],
  halftime: [
    'Half time — {team} head in with the edge. The xG tells the story so far.',
    'The whistle goes for half time. {team} will want more of the same.',
  ],
  secondHalf: ['Second half under way — {team} restart us.', 'Back out for the second half, {team} to kick off.'],
  replay: ['Watch it again — {name} knew exactly where it was going!', 'The replay shows the bend on that finish from {name}.'],
  penaltyGoal: ['{name} scores from the spot — ice cold!', 'Buried! {name} sends the keeper the wrong way.'],
  penaltySave: ['Saved! {name} guesses right and pushes it away!', 'The keeper wins the duel — {name} with the stop!'],
  penaltyMiss: ['Missed! {name} puts it wide of the post!', 'Off target — {name} cannot believe it.'],
};

export function commentaryLine(event, ctx, rng) {
  const pool = LINES[event] || ['Play continues.'];
  let line = pool[Math.floor(rng() * pool.length)];
  if (ctx?.name) line = line.replaceAll('{name}', ctx.name);
  if (ctx?.team) line = line.replaceAll('{team}', ctx.team);
  return line;
}
