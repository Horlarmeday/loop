import { getCurrentUser } from '@/lib/auth';
import { getProficiencyMapData } from '@/lib/dashboard';
import type { ProficiencyMapData } from '@/lib/dashboard/types';
import { ProficiencyMap } from './proficiency-map';

export const dynamic = 'force-dynamic';

export default async function ProficiencyPage() {
  const user = await getCurrentUser();

  let data: ProficiencyMapData;
  let error = false;

  try {
    data = await getProficiencyMapData(user.id);
  } catch (err) {
    console.error('Failed to load proficiency map data', err);
    error = true;
    data = {
      topics: [],
      totalMeasured: 0,
      totalConcepts: 61,
    };
  }

  return <ProficiencyMap data={data} error={error} />;
}
