import { useEffect } from 'react'
import { handleFormKeyDown } from '../utilities/formKeyboardNavigation'

export function useGlobalFormKeyboardNavigation(): void {
  useEffect(() => {
    document.addEventListener('keydown', handleFormKeyDown)
    return () => {
      document.removeEventListener('keydown', handleFormKeyDown)
    }
  }, [])
}
