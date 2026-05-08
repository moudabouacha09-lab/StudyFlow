const fs = require('fs');
const file = 'app/(tabs)/index.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr = 'export default function AppScreen() {\n  const { isReady: isHunterReady';
const replaceStr = `export default function TabIndex() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isReady, subjectsOverview, analytics, coach } = useStudyData();
  const formatProgress = (val) => Math.round(val);
  const getDayOfYear = (date) => {
    const start = new Date(date.getFullYear(), 0, 0);
    const diff = (date.getTime() - start.getTime()) + ((start.getTimezoneOffset() - date.getTimezoneOffset()) * 60 * 1000);
    return Math.floor(diff / 86400000);
  };
  const { isReady: isHunterReady`;

content = content.replace(targetStr, replaceStr);

fs.writeFileSync(file, content);
console.log('Fixed imports and missing vars');
