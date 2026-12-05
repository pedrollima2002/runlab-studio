import { sportNames, type Sport } from './sports.ts'

export function SportSelector({ sport, onChange }: { sport: Sport | null; onChange: (sport: Sport) => void }) {
  return <div className="sport-selector" role="group" aria-label="Modalidade">
    {(Object.keys(sportNames) as Sport[]).map(item => <button className="button" type="button" aria-pressed={sport === item} key={item} onClick={() => onChange(item)}>{sportNames[item]}</button>)}
  </div>
}
