/** The pilot's aircraft choice, kept in step across every picker. */
import { useEffect, useState } from 'react';
import { MyAircraftEvent, loadMyAircraft, saveMyAircraft, type MyAircraft } from './my-aircraft';

export function useMyAircraft(): [MyAircraft, (next: MyAircraft) => void] {
  const [choice, setChoice] = useState<MyAircraft>(loadMyAircraft);
  useEffect(() => {
    const reload = () => setChoice(loadMyAircraft());
    window.addEventListener(MyAircraftEvent, reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener(MyAircraftEvent, reload);
      window.removeEventListener('storage', reload);
    };
  }, []);
  return [choice, saveMyAircraft];
}
