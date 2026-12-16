import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import Select from 'react-select';
import MenuItem from '@mui/material/MenuItem';
import MuiSelect from '@mui/material/Select';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';

const countries = [
  { value: 'pl', label: 'Poland' },
  { value: 'de', label: 'Germany' },
  { value: 'fr', label: 'France' },
  { value: 'es', label: 'Spain' },
];
const pets = [{ value: 'cat', label: 'Cat' }, { value: 'dog', label: 'Dog' }, { value: 'fish', label: 'Fish' }];
const movies = ['Alien', 'Heat', 'Up', 'Jaws', 'Fargo'];

function App() {
  const [country, setCountry] = useState(null);
  const [tags, setTags] = useState([]);
  const [age, setAge] = useState('');
  const [movie, setMovie] = useState(null);
  const [city, setCity] = useState('');
  const [pet, setPet] = useState(null);
  const [sizes, setSizes] = useState([]);
  const [genres, setGenres] = useState([]);
  return (
    <form id="wf" onSubmit={(e) => e.preventDefault()} style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
      <label>Country (React Select, can’t be cleared)
        <Select inputId="country" name="country" options={countries} value={country} onChange={setCountry} classNamePrefix="rs" />
      </label>
      <label>Tags (React Select, multi)
        <Select inputId="tags" name="tags" isMulti options={countries} value={tags} onChange={setTags} classNamePrefix="rs" />
      </label>
      <FormControl fullWidth>
        <InputLabel id="age-label">Age</InputLabel>
        <MuiSelect labelId="age-label" id="age" name="age" value={age} label="Age" onChange={(e) => setAge(e.target.value)}>
          <MenuItem value=""><em>None</em></MenuItem>
          <MenuItem value={10}>Ten</MenuItem>
          <MenuItem value={20}>Twenty</MenuItem>
          <MenuItem value={30}>Thirty</MenuItem>
        </MuiSelect>
      </FormControl>
      <Autocomplete id="movie" options={movies} value={movie} onChange={(_, v) => setMovie(v)}
        renderInput={(params) => <TextField {...params} name="movie" label="Movie" />} />
      <label>Pet (React Select, clearable)
        <Select inputId="pet" name="pet" isClearable options={pets} value={pet} onChange={setPet} />
      </label>
      <FormControl fullWidth>
        <InputLabel id="sizes-label">Sizes</InputLabel>
        <MuiSelect multiple labelId="sizes-label" id="sizes" name="sizes" value={sizes} label="Sizes" onChange={(e) => setSizes(e.target.value)}>
          {['S', 'M', 'L', 'XL'].map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
        </MuiSelect>
      </FormControl>
      <Autocomplete multiple id="genres" options={['Drama', 'Comedy', 'Horror', 'Western']} value={genres} onChange={(_, v) => setGenres(v)}
        renderInput={(params) => <TextField {...params} name="genres" label="Genres" />} />
      <TextField id="city" name="city" label="City" value={city} onChange={(e) => setCity(e.target.value)} />
      <pre id="state">{JSON.stringify({ country: country?.value ?? null, tags: tags.map((t) => t.value), age, movie, city, pet: pet?.value ?? null, sizes, genres })}</pre>
    </form>
  );
}

createRoot(document.getElementById('root')).render(<App />);
