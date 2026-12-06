import SvgIcon, { type SvgIconProps } from '@mui/material/SvgIcon'

/** No IMDB icon in @mui/icons-material (brand marks aren't in that set) -- reproduced as an inline SVG instead of
 * pulling in a whole brand-icon package for one glyph. */
export function ImdbIcon(props: SvgIconProps) {
  return (
    <SvgIcon {...props} viewBox="0 0 24 24">
      <rect x="1" y="4" width="22" height="16" rx="3" fill="#F5C518" />
      <text
        x="12"
        y="15.5"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="bold"
        fontSize="8.5"
        fill="#000000"
      >
        IMDb
      </text>
    </SvgIcon>
  )
}
