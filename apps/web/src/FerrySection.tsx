/** The Ferry section: the aircraft profiles and the planner that uses them. */
import { useState } from 'react';
import { AircraftProfilesCard } from './AircraftProfilesCard';
import { FerryPlannerCard } from './FerryPlannerCard';
import type { DrawnRoute } from './map/route-layers';

export function FerrySection({
  onShow,
}: {
  readonly onShow: (route: DrawnRoute | undefined) => void;
}) {
  const [profilesVersion, setProfilesVersion] = useState(0);
  return (
    <>
      <AircraftProfilesCard onChanged={() => setProfilesVersion((version) => version + 1)} />
      <FerryPlannerCard onShow={onShow} profilesVersion={profilesVersion} />
    </>
  );
}
