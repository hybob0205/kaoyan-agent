const studyPathPattern = /\[[^\]]*\]\([^)]*\)|\/(?:study-hub\/(?:math|english|politics|cs408)\.html|mistake-review\/index\.html)(?:#[^\s）；，。)]+)?/g

export function prepareMathMarkdown(text: string): string {
  // Split around fenced and inline code so literal brackets/paths inside code are preserved.
  return text.split(/(```[\s\S]*?```|`[^`\n]+`)/g).map((segment, index) => {
    if (index % 2 === 1) return segment
    return segment
      .replace(/\\\[/g, '$$$$').replace(/\\\]/g, '$$$$')
      .replace(/\\\(/g, '$').replace(/\\\)/g, '$')
      .replace(studyPathPattern, (match) => match.startsWith('[') ? match : `[${match}](${match})`)
  }).join('')
}
