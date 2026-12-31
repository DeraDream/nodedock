// NodeDock: deep gradients keep the small white rank legible. The lighter tint is for account age.
// [gradient start, gradient end, light text, light tint, dark text, dark tint]
const levels = [
  ['#CB404A', '#AB253C', '#A3263B', '#FFE9ED', '#FFA9B5', '#48232D'], // coral
  ['#087D89', '#09627A', '#076574', '#DAF4F6', '#80E1E6', '#143B43'], // teal
  ['#078353', '#066345', '#066341', '#DCF6E9', '#87E8B6', '#173E30'], // jade
  ['#2672D5', '#284CBE', '#204FA8', '#E4EFFF', '#A5CCFF', '#1C3556'], // blue
  ['#A46200', '#B44709', '#8B4B04', '#FFF0D2', '#FFD181', '#473218'], // amber
  ['#A53AD2', '#5143D8', '#6538AE', '#F0E8FF', '#D7B9FF', '#382659'], // violet
  ['#1266A8', '#173B79', '#174E84', '#E2EEFA', '#A8D5FF', '#1B344E'],
  ['#B34F62', '#783C68', '#87384F', '#FBE8ED', '#FFB9CA', '#4A2938'],
  ['#A66A0A', '#70420C', '#805208', '#FFF0D7', '#FFD48C', '#493319'],
  ['#5948A6', '#193B68', '#4C438E', '#EAE9FA', '#C8C4FF', '#302B4B'],
] as const;

export function levelGradientColor(rank: number): string {
  return rank < 1 ? '#858B94' : levels[Math.min(rank, levels.length) - 1][1];
}

export function memberLevelColors(rank: number | undefined, dark: boolean) {
  if (rank === undefined || !Number.isInteger(rank) || rank < 1) return null;
  const [start, end, lightText, lightFill, darkText, darkFill] =
    levels[Math.min(rank, levels.length) - 1];
  return {
    color: dark ? darkText : lightText,
    backgroundColor: dark ? darkFill : lightFill,
    badge: {
      backgroundColor: end,
      experimental_backgroundImage: `linear-gradient(115deg, ${start}, ${end})`,
    },
  };
}
