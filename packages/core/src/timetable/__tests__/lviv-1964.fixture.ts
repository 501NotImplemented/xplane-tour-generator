/**
 * The pilot's own sheet, read line by line: departures from Lviv airport,
 * 1 December 1964 to 14 May 1965 (Lviv agency of Aeroflot). Destination,
 * days, departure, arrival, fare in rubles, as printed; the airports are
 * one reading of the cities (Moscow: Vnukovo is a guess, the sheet does
 * not say).
 */
import { LineReading, type TimetableLine } from '../timetable';

const rows: readonly (readonly [string, string | null, string, string, string, string])[] = [
  ['Москва', 'UUWW', 'еж.', '15-45', '18-00', '23'],
  ['Москва', 'UUWW', 'еж.', '7-55', '10-10', '23'],
  ['Бердянск', 'UKDB', '2, 4, 6', '8-00', '12-40', '20'],
  ['Вильнюс', 'EYVI', '3, 5, 7', '12-55', '15-20', '15'],
  ['Винница', 'UKWW', '1,3,5,7', '8-15', '9-45', '9'],
  ['Днепропет.', 'UKDD', '1,3,5,7', '8-15', '11-35', '18'],
  ['Донецк', 'UKCC', 'еж.', '7-45', '12-40', '21'],
  ['Запорожье', 'UKDE', '2, 4, 6', '8-00', '11-25', '19'],
  ['Каунас', 'EYKA', '3, 5, 7', '12-55', '16-35', '17'],
  ['Киев', 'UKKK', 'еж.', '14-25', '15-35', '12'],
  ['Киев', 'UKKK', 'еж.', '7-45', '9-15', '12'],
  ['Киев', 'UKKK', 'еж.', '18-40', '20-10', '12'],
  ['Киев', 'UKKK', '3, 5, 7', '8-05', '9-15', '12'],
  ['Кривой Рог', 'UKDR', '2, 4, 6', '8-00', '10-15', '16'],
  ['Куйбышев', 'UWWW', '3, 5, 7', '8-05', '12-55', '34'],
  ['Ленинград', 'ULLI', 'еж.', '8-35', '11-10', '23'],
  ['Луганск', 'UKCW', '1,3,5,7', '8-15', '13-05', '22'],
  ['Минск', 'UMMM', 'еж.', '20-35', '22-40', '13'],
  ['Мин. Воды', 'URMM', '1, 3, 5', '13-50', '17-45', '31'],
  ['Одесса', 'UKOO', 'еж.', '8-40', '10-30', '15'],
  ['Полтава', 'UKHP', 'еж.', '7-45', '11-10', '16'],
  ['Ростов', 'URRR', '1, 3, 5', '13-50', '15-55', '24'],
  ['Свердловск', 'USSS', '3, 5, 7', '8-05', '17-10', '46'],
  ['Симфероп.', 'UKFF', 'еж.', '8-40', '12-05', '22'],
  ['Ужгород', 'UKLU', 'еж.', '7-50', '9-10', '6'],
  ['Ужгород', 'UKLU', 'еж.', '11-55', '13-15', '6'],
  ['Ужгород', 'UKLU', 'еж.', '15-15', '16-35', '6'],
  ['Харьков', 'UKHH', 'еж.', '14-25', '17-50', '18'],
  ['Челябинск', 'USCC', '3, 5, 7', '8-05', '15-25', '47'],
];

export const lvivLines: readonly TimetableLine[] = rows.map(
  ([to, toIdent, days, departs, arrives, fare]) => ({
    from: 'Львов',
    to,
    fromIdent: 'UKLL',
    toIdent,
    flightNumber: null,
    aircraft: null,
    days,
    departs,
    arrives,
    fare,
    remarks: null,
    reading: LineReading.sure,
  }),
);
