// NodeDock: deep gradients keep the small white rank legible. The lighter tint is for account age.
// [gradient start, gradient end, light text, light tint, dark text, dark tint]
const levels = [
  ['#CB404A', '#AB253C', '#A3263B', '#FFE9ED', '#FFA9B5', '#48232D'], // coral
  ['#087D89', '#09627A', '#076574', '#DAF4F6', '#80E1E6', '#143B43'], // teal
  ['#078353', '#066345', '#066341', '#DCF6E9', '#87E8B6', '#173E30'], // jade
  ['#2672D5', '#284CBE', '#204FA8', '#E4EFFF', '#A5CCFF', '#1C3556'], // blue
  ['#A46200', '#B44709', '#8B4B04', '#FFF0D2', '#FFD181', '#473218'], // amber
  ['#A53AD2', '#5143D8', '#6538AE', '#F0E8FF', '#D7B9FF', '#382659'], // violet
] as const;

export function memberLevelColors(rank: number | undefined, dark: boolean) {
  if (rank === undefined || !Number.isInteger(rank) || rank < 1 || rank > levels.length)
    return null;
  const [start, end, lightText, lightFill, darkText, darkFill] = levels[rank - 1];
  return {
    color: dark ? darkText : lightText,
    backgroundColor: dark ? darkFill : lightFill,
    badge: {
      backgroundColor: end,
      experimental_backgroundImage: `linear-gradient(115deg, ${start}, ${end})`,
    },
  };
}
