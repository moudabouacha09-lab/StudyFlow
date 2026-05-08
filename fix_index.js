const fs = require('fs');
const file = 'app/(tabs)/index.tsx';
let content = fs.readFileSync(file, 'utf8');

const lines = content.split('\n');
const errorLineIndex = lines.findIndex(line => line.includes('const { isReady: isHunterReady, syncSubjectProgressAchievement, profile } = useHunter();') && !line.includes('export'));

if (errorLineIndex !== -1) {
  const line = lines[errorLineIndex];
  const splitIndex = line.indexOf('  const { isReady');
  if (splitIndex !== -1) {
    const stringPart = line.slice(0, splitIndex) + '💪",';
    const funcPart = line.slice(splitIndex);
    
    lines[errorLineIndex] = stringPart + '\n];\n\nexport default function AppScreen() {\n' + funcPart;
    fs.writeFileSync(file, lines.join('\n'));
    console.log('Fixed line 59');
  }
}
