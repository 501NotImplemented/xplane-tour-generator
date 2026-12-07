import { describe, expect, it } from 'vitest';
import { readOurAirports, readOurCountries, readOurRegions } from '../ourairports';

const header =
  '"id","ident","type","name","latitude_deg","longitude_deg","elevation_ft","continent","iso_country","iso_region","municipality","scheduled_service","icao_code","iata_code","gps_code","local_code","home_link","wikipedia_link","keywords"';

describe('readOurAirports', () => {
  it('reads airports and leaves out rows without a position', () => {
    const csv = `${header}
6000,"UKKK","medium_airport","Kyiv International Airport (Zhuliany)",50.401901,30.4497,587,"EU","UA","UA-30","Kyiv","yes","UKKK","IEV","UKKK","","","https://en.wikipedia.org/wiki/Kyiv_International_Airport_(Zhuliany)","Міжнародний аеропорт ""Київ"", Kiev"
6001,"XX-0001","small_airport","Broken",,30,0,"EU","UA","UA-30","","no","","","","","","",""
`;
    expect(readOurAirports(csv)).toEqual([
      {
        id: 6000,
        ident: 'UKKK',
        type: 'medium_airport',
        name: 'Kyiv International Airport (Zhuliany)',
        latitude: 50.401901,
        longitude: 30.4497,
        isoCountry: 'UA',
        isoRegion: 'UA-30',
        municipality: 'Kyiv',
        scheduledService: true,
        icaoCode: 'UKKK',
        iataCode: 'IEV',
        gpsCode: 'UKKK',
        localCode: null,
        keywords: 'Міжнародний аеропорт "Київ", Kiev',
        wikipediaLink: 'https://en.wikipedia.org/wiki/Kyiv_International_Airport_(Zhuliany)',
      },
    ]);
  });
});

describe('readOurCountries', () => {
  it('reads countries', () => {
    const csv = `"id","code","name","continent","wikipedia_link","keywords"
302719,"UA","Ukraine","EU","https://en.wikipedia.org/wiki/Ukraine","Аеропорти України"
`;
    expect(readOurCountries(csv)).toEqual([
      { code: 'UA', name: 'Ukraine', continent: 'EU', keywords: 'Аеропорти України' },
    ]);
  });
});

describe('readOurRegions', () => {
  it('reads region codes and names, leaving out rows without a name', () => {
    const csv = `"id","code","local_code","name","continent","iso_country","wikipedia_link","keywords"
1,"UA-46",46,"Lviv Oblast","EU","UA","",""
2,"UA-99",99,"","EU","UA","",""
3,"UA-U-A","U-A","(unassigned)","EU","UA","",""
`;
    expect(readOurRegions(csv)).toEqual([
      { code: 'UA-46', name: 'Lviv Oblast' },
      { code: 'UA-U-A', name: '(unassigned)' },
    ]);
  });
});
