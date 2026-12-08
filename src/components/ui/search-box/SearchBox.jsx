import { useId } from 'react';
import './SearchBox.css';
import { Search } from 'lucide-react';

export function SearchBox({
  id,
  name,
  value,
  onChange,
  placeholder = 'Tìm kiếm…',
  maxLength,
  label = 'Tìm kiếm',
  className = '',
}) {
  const fallbackId = useId();
  const inputId = id || fallbackId;
  return (
    <label className={`search-box-field ${className}`} htmlFor={inputId}>
      <Search size={17} />
      <input
        id={inputId}
        name={name || inputId}
        type="search"
        className="search-box-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-label={label}
      />
    </label>
  );
}
