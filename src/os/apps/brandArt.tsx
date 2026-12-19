import type { ReactNode } from 'react';
import { Cast, FolderOpen, Settings, type LucideIcon } from 'lucide-react';
import type { Glyph } from './catalog';

/**
 * Offline brand art. Every glyph is drawn on a fixed artboard so it scales crisply at any tile size:
 * banner = 160x90 (16:9 TV tile), icon = 100x100. Marks are Simple Icons paths (CC0, 24x24 box) or hand-drawn.
 */
const W = 160;
const CY = 45;

const D = {
  netflixDiag: 'M5.398 0l8.348 23.602c2.346.059 4.856.398 4.856.398L10.113 0H5.398z',
  netflixRight: 'M13.887 0v9.172l4.715 13.33V0h-4.715z',
  netflixLeft: 'M5.398 1.5V24c1.873-.225 2.81-.312 4.715-.398V14.83L5.398 1.5z',
  max: 'M3.784 8.716c-.655 0-1.32.29-2.173.946v-.78H0v6.236h1.715V11.24c.749-.592 1.091-.78 1.372-.78.333 0 .551.209.551.729v3.928h1.715V11.23c.748-.582 1.081-.769 1.372-.769.333 0 .55.208.55.728v3.928H8.99v-4.53c0-1.403-.8-1.871-1.57-1.871-.654 0-1.32.27-2.192.936-.28-.697-.894-.936-1.444-.936zm8.689 0c-1.705 0-3.118 1.466-3.118 3.284 0 1.82 1.413 3.285 3.118 3.285.842 0 1.570-.312 2.131-.988v.82h1.632V8.883h-1.632v.822c-.561-.676-1.29-.988-2.131-.988zm4.064.166c.707 1.102 1.507 2.090 2.443 3.077a26.593 26.593 0 0 0-2.443 3.160h2.069a13.603 13.603 0 0 1 1.673-2.183 14.067 14.067 0 0 1 1.632 2.182H24a25.142 25.142 0 0 0-2.432-3.160A23.918 23.918 0 0 0 24 8.883h-2.047a14.650 14.650 0 0 1-1.674 2.110 13.357 13.357 0 0 1-1.674-2.110zm-3.804 1.279c1.018 0 1.840.820 1.840 1.840a1.837 1.837 0 0 1-1.840 1.839c-1.019 0-1.840-.820-1.840-1.840 0-1.018.821-1.840 1.840-1.840zm0 .415c-.780 0-1.414.633-1.414 1.423s.634 1.424 1.413 1.424c.780 0 1.414-.634 1.414-1.424s-.634-1.424-1.414-1.424z',
  hulu: 'M14.707 15.957h1.912V8.043h-1.912zm-3.357-2.256a.517.517 0 01-.512.511H9.727a.517.517 0 01-.512-.511v-3.19H7.303v3.345c0 1.368.879 2.09 2.168 2.09h1.868c1.189 0 1.912-.856 1.912-2.09V10.51h-1.912c.01 0 .01 3.09.01 3.19zm10.75-3.19v3.19a.517.517 0 01-.512.511h-1.112a.517.517 0 01-.511-.511v-3.19h-1.912v3.345c0 1.368.878 2.09 2.167 2.09h1.868c1.19 0 1.912-.856 1.912-2.09V10.51zm-18.32 0H2.557c-.434 0-.645.11-.645.11V8.044H0v7.903h1.9v-3.179c0-.278.234-.511.512-.511h1.112c.278 0 .511.233.511.511v3.19h1.912v-3.446c0-1.445-.967-2-2.167-2Z',
  appletv: 'M20.57 17.735h-1.815l-3.34-9.203h1.633l2.02 5.987c.075.231.273.9.586 2.012l.297-.997.33-1.006 2.094-6.004H24zm-5.344-.066a5.76 5.76 0 0 1-1.55.207c-1.23 0-1.84-.693-1.84-2.087V9.646h-1.063V8.532h1.121V7.081l1.476-.602v2.062h1.707v1.113H13.38v5.805c0 .446.074.75.214.932.14.182.396.264.75.264.207 0 .495-.041.883-.115zm-7.29-5.343c.017 1.764 1.55 2.358 1.567 2.366-.017.042-.248.842-.808 1.658-.487.71-.99 1.418-1.79 1.435-.783.016-1.03-.462-1.93-.462-.89 0-1.17.445-1.913.478-.758.025-1.344-.775-1.838-1.484-.998-1.451-1.765-4.098-.734-5.88.51-.89 1.426-1.451 2.416-1.46.75-.016 1.468.512 1.93.512.461 0 1.327-.627 2.234-.536.38.016 1.452.157 2.136 1.154-.058.033-1.278.743-1.27 2.219M6.468 7.988c.404-.495.685-1.18.61-1.864-.585.025-1.294.388-1.723.883-.38.437-.71 1.138-.619 1.806.652.05 1.328-.338 1.732-.825Z',
  spotify: 'M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z',
  kodi: 'M12.03.047c-.226 0-.452.107-.669.324-.922.922-1.842 1.845-2.763 2.768-.233.233-.455.48-.703.695-.31.267-.405.583-.399.988.02 1.399.008 2.799.008 4.198 0 1.453-.002 2.907 0 4.36 0 .11.002.223.03.327.087.337.303.393.546.15 1.31-1.31 2.618-2.622 3.928-3.933l4.449-4.453c.43-.431.43-.905 0-1.336L12.697.37c-.216-.217-.442-.324-.668-.324zm7.224 7.23c-.223 0-.445.104-.65.309L14.82 11.37c-.428.429-.427.895 0 1.322l3.76 3.766c.44.44.908.44 1.346.002 1.215-1.216 2.427-2.433 3.644-3.647.182-.18.353-.364.43-.615v-.33c-.077-.251-.246-.436-.428-.617-1.224-1.22-2.443-2.445-3.666-3.668-.205-.205-.429-.307-.652-.307zM4.18 7.611c-.086.014-.145.094-.207.157L.209 11.572c-.28.284-.278.677.004.96l2.043 2.046c.59.59 1.177 1.182 1.767 1.772.169.168.33.139.416-.084.044-.114.062-.242.063-.364.004-1.283.004-2.567.004-3.851h-.002V8.184c0-.085-.01-.169-.022-.252-.019-.135-.072-.258-.207-.309a.186.186 0 0 0-.095-.012zm7.908 6.838c-.224 0-.447.106-.656.315L7.66 18.537c-.433.434-.433.899.002 1.334 1.215 1.216 2.43 2.43 3.643 3.649.18.18.361.354.611.433h.33c.244-.069.423-.226.598-.402 1.222-1.23 2.45-2.453 3.676-3.68.43-.43.427-.905-.004-1.338l-3.772-3.773c-.208-.208-.432-.311-.656-.31z',
  twitch: 'M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z',
  vlc: 'M12.032 0c-.882 0-1.055.136-1.055.136-.174.056-.356.255-.41.43L9.683 3.381c.473.173 1.322.427 2.234.427 1.099 0 2.017-.35 2.376-.508L13.435.566c-.055-.176-.237-.371-.407-.438 0 0-.114-.129-.997-.129zm3.564 7.455c-.36.34-1.327.937-3.68.937-2.292 0-3.188-.568-3.52-.911L7.006 11.904c.227.361 1.254 1.559 4.885 1.559 3.757 0 4.854-1.347 5.065-1.674zm-8.59 4.449-1.002 3.192H4.343c-.249 0-.51.193-.583.432L1.426 23.159a.396.396 0 0 0-.017.154c0 .005-.002.01-.002.016 0 .084.023.226.023.226.032.246.261.445.51.445h20.119c.249 0 .477-.199.51-.445 0 0 .023-.142.023-.226a.02.02 0 0 0-.002-.01.32.32 0 0 0 .002-.031.41.41 0 0 0-.019-.128l-2.334-7.632c-.073-.238-.334-.431-.583-.431h-1.664l.201.639c-.241.485-1.489 2.38-6.303 2.38-4.6 0-5.829-1.73-6.111-2.307z',
  tubi: 'M16.696 15.272v-.752c.4.548 1.107.917 1.934.917 1.475 0 2.28-.956 2.28-2.865 0-1.714-.893-2.858-2.235-2.858-.851 0-1.55.347-1.979.908v-2.06h-2.674v6.71zm1.57-2.614c0 .827-.337 1.275-.827 1.275-.486 0-.837-.452-.837-1.275s.342-1.28.837-1.28c.495 0 .828.452.828 1.28zM6.94 9.988v3.6c0 1.236.754 1.841 1.955 1.841.959 0 1.625-.396 2.028-1.064v.91h2.597V9.989h-2.675v3.14c0 .493-.346.693-.666.693-.321 0-.568-.192-.568-.655V9.989Zm14.39 0H24v5.276h-2.67ZM6.553 11.136c0 .781-.635 1.415-1.42 1.415-.783 0-1.419-.634-1.419-1.415 0-.782.636-1.415 1.42-1.415.784 0 1.42.633 1.42 1.415zM3.49 9.702v2.668c.005.653.327.924.976.924.225 0 .526-.053.672-.166v1.931c-.49.243-.869.378-1.535.378 0 0-.069 0-.18-.006l-.003.006c-1.614 0-2.51-1.035-2.482-2.686v-.47H0V9.99h.92V8.563h2.569Z',
  crunchyroll: 'M2.909 13.436C2.914 7.61 7.642 2.893 13.468 2.898c5.576.005 10.137 4.339 10.51 9.819q.021-.351.022-.706C24.007 5.385 18.64.006 12.012 0S.007 5.36 0 11.988 5.36 23.994 11.988 24q.412 0 .815-.027c-5.526-.338-9.9-4.928-9.894-10.538Zm16.284.155a4.1 4.1 0 0 1-4.095-4.103 4.1 4.1 0 0 1 2.712-3.855 8.95 8.95 0 0 0-4.187-1.037 9.007 9.007 0 1 0 8.997 9.016q-.001-.847-.15-1.651a4.1 4.1 0 0 1-3.278 1.63Z',
  jellyfin: 'M12 .002C8.826.002-1.398 18.537.16 21.666c1.56 3.129 22.14 3.094 23.682 0C25.384 18.573 15.177 0 12 0zm7.76 18.949c-1.008 2.028-14.493 2.05-15.514 0C3.224 16.9 9.92 4.755 12.003 4.755c2.081 0 8.77 12.166 7.759 14.196zM12 9.198c-1.054 0-4.446 6.15-3.930 7.189.518 1.040 7.348 1.027 7.860 0 .511-1.027-2.874-7.190-3.930-7.190z',
  ytmusic: 'M12 0C5.376 0 0 5.376 0 12s5.376 12 12 12 12-5.376 12-12S18.624 0 12 0zm0 19.104c-3.924 0-7.104-3.18-7.104-7.104S8.076 4.896 12 4.896s7.104 3.18 7.104 7.104-3.18 7.104-7.104 7.104zm0-13.332c-3.432 0-6.228 2.796-6.228 6.228S8.568 18.228 12 18.228s6.228-2.796 6.228-6.228S15.432 5.772 12 5.772zM9.684 15.54V8.46L15.816 12l-6.132 3.54z',
  stremio: 'M12 0a1.2 1.2 0 0 0-.85.354L.353 11.15c-.47.47-.47 1.227 0 1.697L11.15 23.647a1.2 1.2 0 0 0 1.7 0l10.797-10.8c.47-.47.47-1.226 0-1.696L12.85.354A1.2 1.2 0 0 0 12 0zm-1.674 7.586a.2.2 0 0 1 .002 0 .2.2 0 0 1 .129.04l5.729 4.214a.2.2 0 0 1 0 .323l-5.73 4.213a.2.2 0 0 1-.317-.16v-8.43a.2.2 0 0 1 .187-.2z',
  pandora: 'M1.882 0v24H8.32a1.085 1.085 0 001.085-1.085v-4.61h1.612c7.88 0 11.103-4.442 11.103-9.636C22.119 2.257 17.247 0 12.662 0H1.882Z',
  applemusic: 'M23.994 6.124a9.23 9.23 0 00-.24-2.19c-.317-1.31-1.062-2.31-2.18-3.043a5.022 5.022 0 00-1.877-.726 10.496 10.496 0 00-1.564-.15c-.04-.003-.083-.01-.124-.013H5.986c-.152.01-.303.017-.455.026-.747.043-1.49.123-2.193.4-1.336.53-2.3 1.452-2.865 2.78-.192.448-.292.925-.363 1.408-.056.392-.088.785-.1 1.18 0 .032-.007.062-.01.093v12.223c.01.14.017.283.027.424.05.815.154 1.624.497 2.373.65 1.42 1.738 2.353 3.234 2.801.42.127.856.187 1.293.228.555.053 1.11.06 1.667.06h11.03a12.5 12.5 0 001.57-.1c.822-.106 1.596-.35 2.295-.81a5.046 5.046 0 001.88-2.207c.186-.42.293-.87.37-1.324.113-.675.138-1.358.137-2.04-.002-3.8 0-7.595-.003-11.393zm-6.423 3.99v5.712c0 .417-.058.827-.244 1.206-.29.59-.76.962-1.388 1.14-.35.1-.706.157-1.07.173-.95.045-1.773-.6-1.943-1.536a1.88 1.88 0 011.038-2.022c.323-.16.67-.25 1.018-.324.378-.082.758-.153 1.134-.24.274-.063.457-.23.51-.516a.904.904 0 00.02-.193c0-1.815 0-3.63-.002-5.443a.725.725 0 00-.026-.185c-.04-.15-.15-.243-.304-.234-.16.01-.318.035-.475.066-.76.15-1.52.303-2.28.456l-2.325.47-1.374.278c-.016.003-.032.01-.048.013-.277.077-.377.203-.39.49-.002.042 0 .086 0 .13-.002 2.602 0 5.204-.003 7.805 0 .42-.047.836-.215 1.227-.278.64-.77 1.04-1.434 1.233-.35.1-.71.16-1.075.172-.96.036-1.755-.6-1.92-1.544-.14-.812.23-1.685 1.154-2.075.357-.15.73-.232 1.108-.31.287-.06.575-.116.86-.177.383-.083.583-.323.6-.714v-.15c0-2.96 0-5.922.002-8.882 0-.123.013-.25.042-.37.07-.285.273-.448.546-.518.255-.066.515-.112.774-.165.733-.15 1.466-.296 2.2-.444l2.27-.46c.67-.134 1.34-.27 2.01-.403.22-.043.442-.088.663-.106.31-.025.523.17.554.482.008.073.012.148.012.223.002 1.91.002 3.822 0 5.732z',
  steam: 'M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z',
  nvidia: 'M8.948 8.798v-1.43a6.7 6.7 0 0 1 .424-.018c3.922-.124 6.493 3.374 6.493 3.374s-2.774 3.851-5.75 3.851c-.398 0-.787-.062-1.158-.185v-4.346c1.528.185 1.837.857 2.747 2.385l2.04-1.714s-1.492-1.952-4-1.952a6.016 6.016 0 0 0-.796.035m0-4.735v2.138l.424-.027c5.45-.185 9.01 4.47 9.01 4.47s-4.08 4.964-8.33 4.964c-.37 0-.733-.035-1.095-.097v1.325c.3.035.61.062.91.062 3.957 0 6.82-2.023 9.593-4.408.459.371 2.34 1.263 2.73 1.652-2.633 2.208-8.772 3.984-12.253 3.984-.335 0-.653-.018-.971-.053v1.864H24V4.063zm0 10.326v1.131c-3.657-.654-4.673-4.46-4.673-4.46s1.758-1.944 4.673-2.262v1.237H8.94c-1.528-.186-2.73 1.245-2.73 1.245s.68 2.412 2.739 3.11M2.456 10.9s2.164-3.197 6.5-3.533V6.201C4.153 6.59 0 10.653 0 10.653s2.35 6.802 8.948 7.42v-1.237c-4.84-.6-6.492-5.936-6.492-5.936z',
  paramount: 'M12 2.437c-6.627 0-12 5.373-12 12 0 2.669.873 5.133 2.346 7.126.503-.218.783-.542.983-.791l2.234-2.858a.467.467 0 0 1 .179-.138l.336-.146 3.674-4.659.534-.417 1.094-1.524a.482.482 0 0 1 .101-.102l.478-.347a.34.34 0 0 1 .398-.004l.578.407c.308.216.557.504.726.84l2.322 4.077c.051.09.09.129.182.174.454.227.732.268 1.33.913.277.304 1.495 1.666 3.203 3.784.236.318.538.588.963.783A11.948 11.948 0 0 0 24 14.437c0-6.627-5.373-12-12-12',
  playBlue: 'M1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087L1.337.924z',
  playGreen: 'M13.544 10.989l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179l11.04 10.973z',
  playYellow: 'M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594z',
  playRed: 'M13.544 13.056l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54-3.23-3.21z',
} as const;

type MarkFn = (cx: number, cy: number, size: number) => ReactNode;

const tx = (cx: number, cy: number, size: number) => 'translate(' + (cx - size / 2) + ' ' + (cy - size / 2) + ') scale(' + size / 24 + ')';

const path = (d: string, fill: string): MarkFn => (cx, cy, size) => <path d={d} fill={fill} transform={tx(cx, cy, size)} />;

const ytMark: MarkFn = (cx, cy, size) => {
  const h = size * 0.7;
  return (
    <g>
      <rect x={cx - size / 2} y={cy - h / 2} width={size} height={h} rx={size * 0.22} fill="#ff0033" />
      <path d={'M' + (cx - size * 0.14) + ' ' + (cy - size * 0.19) + 'L' + (cx + size * 0.22) + ' ' + cy + 'L' + (cx - size * 0.14) + ' ' + (cy + size * 0.19) + 'Z'} fill="#fff" />
    </g>
  );
};

const smartTubeMark: MarkFn = (cx, cy, size) => {
  const h = size * 0.66;
  const top = cy - size * 0.42;
  return (
    <g>
      <rect x={cx - size / 2} y={top} width={size} height={h} rx={size * 0.17} fill="#ff3d3d" />
      <path d={'M' + (cx - size * 0.12) + ' ' + (top + h * 0.26) + 'L' + (cx + size * 0.18) + ' ' + (top + h / 2) + 'L' + (cx - size * 0.12) + ' ' + (top + h * 0.74) + 'Z'} fill="#fff" />
      <path d={'M' + (cx - size * 0.2) + ' ' + (cy + size * 0.4) + 'H' + (cx + size * 0.2)} stroke="#ff3d3d" strokeWidth={size * 0.08} strokeLinecap="round" />
    </g>
  );
};

const netflixN: MarkFn = (cx, cy, size) => (
  <g transform={tx(cx, cy, size)}>
    <path d={D.netflixLeft} fill="#b1060f" />
    <path d={D.netflixRight} fill="#b1060f" />
    <path d={D.netflixDiag} fill="#e50914" />
  </g>
);

const plexChevron: MarkFn = (cx, cy, size) => {
  const k = size / 44;
  return <path d="M2 2H14L30 22L14 42H2L18 22Z" fill="#ebaf00" transform={'translate(' + (cx - 16 * k) + ' ' + (cy - 22 * k) + ') scale(' + k + ')'} />;
};

const jellyMark: MarkFn = (cx, cy, size) => <path d={D.jellyfin} fill="url(#ro-jelly)" transform={tx(cx, cy, size)} />;

const ytMusicMark: MarkFn = (cx, cy, size) => (
  <g>
    <circle cx={cx} cy={cy} r={size * 0.3} fill="#fff" />
    <path d={D.ytmusic} fill="#ff0033" transform={tx(cx, cy, size)} />
  </g>
);

const chromeMark: MarkFn = (cx, cy, size) => (
  <g transform={tx(cx, cy, size)}>
    <path d="M12 12L2.474 6.5A11 11 0 0 1 21.526 6.5Z" fill="#ea4335" />
    <path d="M12 12L21.526 6.5A11 11 0 0 1 12 23Z" fill="#fbbc04" />
    <path d="M12 12L12 23A11 11 0 0 1 2.474 6.5Z" fill="#34a853" />
    <circle cx="12" cy="12" r="5.3" fill="#fff" />
    <circle cx="12" cy="12" r="4.2" fill="#4285f4" />
  </g>
);

const playMark: MarkFn = (cx, cy, size) => (
  <g transform={tx(cx, cy, size)}>
    <path d={D.playBlue} fill="#00a0ff" />
    <path d={D.playGreen} fill="#00d26a" />
    <path d={D.playYellow} fill="#ffc400" />
    <path d={D.playRed} fill="#ff3a44" />
  </g>
);

const lucideMark = (Icon: LucideIcon, color: string): MarkFn => (cx, cy, size) => (
  <g style={{ color }}>
    <Icon x={cx - size / 2} y={cy - size / 2} width={size} height={size} strokeWidth={1.7} />
  </g>
);

interface WordOpts {
  size: number;
  w: number;
  weight?: number;
  fill?: string;
  serif?: boolean;
}

function Word({ x, y, size, w, weight = 700, fill = '#fff', serif, anchor, children }: WordOpts & { x: number; y: number; anchor?: 'start' | 'middle'; children: string }) {
  return (
    <text x={x} y={y} fontSize={size} fontWeight={weight} fill={fill} textLength={w} lengthAdjust="spacingAndGlyphs" textAnchor={anchor} className={serif ? 'ro-serif' : undefined}>
      {children}
    </text>
  );
}

/** mark + wordmark, centred as one group on the banner artboard */
function lockup(mark: MarkFn, m: number, text: string, opts: WordOpts & { gap?: number }) {
  const gap = opts.gap ?? 8;
  const x0 = (W - (m + gap + opts.w)) / 2;
  return (
    <>
      {mark(x0 + m / 2, CY, m)}
      <Word x={x0 + m + gap} y={CY + opts.size * 0.36} {...opts}>
        {text}
      </Word>
    </>
  );
}

const wordmark = (d: string, fill: string, width: number, cx = 80, cy = CY) => path(d, fill)(cx, cy, width);

const jellyDefs = (
  <defs>
    <linearGradient id="ro-jelly" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#aa5cc3" />
      <stop offset="1" stopColor="#00a4dc" />
    </linearGradient>
  </defs>
);

const disneyArcDefs = (
  <defs>
    <linearGradient id="ro-disney" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#fff" stopOpacity="0" />
      <stop offset="0.55" stopColor="#fff" stopOpacity="0.95" />
      <stop offset="1" stopColor="#9fd8ff" stopOpacity="0.3" />
    </linearGradient>
  </defs>
);

const PEACOCK_DOTS = ['#fccc12', '#ff7112', '#ef1541', '#6e55dc', '#069de0', '#05ac3f'];

function primeBanner() {
  const x0 = 17;
  return (
    <>
      <Word x={x0} y={50} size={27} w={64} weight={760}>
        prime
      </Word>
      <Word x={x0 + 70} y={50} size={27} w={58} weight={430}>
        video
      </Word>
      <path d={'M' + (x0 + 2) + ' 57Q' + (x0 + 30) + ' 68 ' + (x0 + 58) + ' 55'} stroke="#1a98ff" strokeWidth={3.2} strokeLinecap="round" fill="none" />
      <path d={'M' + (x0 + 51) + ' 53.2L' + (x0 + 59) + ' 54.6L' + (x0 + 55.5) + ' 61.4'} stroke="#1a98ff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  );
}

export interface GlyphArt {
  banner: ReactNode;
  icon: ReactNode;
}

const ART: Record<Glyph, GlyphArt> = {
  youtube: {
    banner: lockup(ytMark, 31, 'YouTube', { size: 20, w: 74, weight: 680, gap: 7 }),
    icon: ytMark(50, 50, 62),
  },
  netflix: {
    banner: (
      <g transform="translate(80 45) scale(1 1.34)">
        <Word x={0} y={8.6} size={24} w={108} weight={860} fill="#e50914" anchor="middle">
          NETFLIX
        </Word>
      </g>
    ),
    icon: netflixN(50, 50, 64),
  },
  prime: {
    banner: primeBanner(),
    icon: (
      <>
        <Word x={50} y={52} size={30} w={70} weight={760} anchor="middle">
          prime
        </Word>
        <path d="M18 60Q48 74 80 58" stroke="#1a98ff" strokeWidth={4} strokeLinecap="round" fill="none" />
        <path d="M72 55.5L81.5 57.5L77.5 65.5" stroke="#1a98ff" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </>
    ),
  },
  disney: {
    banner: (
      <>
        {disneyArcDefs}
        <path d="M28 52Q84 2 140 42" stroke="url(#ro-disney)" strokeWidth={1.5} fill="none" strokeLinecap="round" />
        <Word x={30} y={62} size={38} w={86} weight={400} serif>
          Disney
        </Word>
        <Word x={120} y={59} size={30} w={17} weight={300}>
          +
        </Word>
      </>
    ),
    icon: (
      <>
        {disneyArcDefs}
        <path d="M14 58Q52 12 88 48" stroke="url(#ro-disney)" strokeWidth={2.2} fill="none" strokeLinecap="round" />
        <Word x={26} y={74} size={54} w={34} weight={400} serif>
          D
        </Word>
        <Word x={60} y={68} size={36} w={20} weight={300}>
          +
        </Word>
      </>
    ),
  },
  max: {
    banner: (
      <>
        <Word x={20} y={53} size={23} w={52} weight={880}>
          HBO
        </Word>
        <path d={D.max} fill="#fff" transform={'translate(78 ' + (CY - 12 * 2.6) + ') scale(2.6)'} />
      </>
    ),
    icon: (
      <>
        <Word x={50} y={48} size={28} w={62} weight={880} anchor="middle">
          HBO
        </Word>
        <path d={D.max} fill="#fff" transform={'translate(' + (50 - 12 * 2.4) + ' ' + (66 - 12 * 2.4) + ') scale(2.4)'} />
      </>
    ),
  },
  hulu: {
    banner: wordmark(D.hulu, '#1ce783', 88),
    icon: wordmark(D.hulu, '#1ce783', 74, 50, 50),
  },
  appletv: {
    banner: wordmark(D.appletv, '#f5f5f7', 84),
    icon: wordmark(D.appletv, '#f5f5f7', 70, 50, 50),
  },
  paramount: {
    banner: lockup(path(D.paramount, '#fff'), 34, 'Paramount+', { size: 16, w: 88, weight: 600 }),
    icon: path(D.paramount, '#fff')(50, 52, 64),
  },
  peacock: {
    banner: (
      <>
        <Word x={22} y={54} size={27} w={100} weight={820}>
          peacock
        </Word>
        {PEACOCK_DOTS.map((c, i) => (
          <circle key={c} cx={131} cy={30 + i * 6} r={2.5} fill={c} />
        ))}
      </>
    ),
    icon: (
      <>
        <Word x={26} y={66} size={58} w={36} weight={820}>
          p
        </Word>
        {PEACOCK_DOTS.map((c, i) => (
          <circle key={c} cx={72} cy={28 + i * 9} r={3.8} fill={c} />
        ))}
      </>
    ),
  },
  plex: {
    banner: lockup(plexChevron, 34, 'plex', { size: 30, w: 58, weight: 800, gap: 9 }),
    icon: plexChevron(50, 50, 58),
  },
  jellyfin: {
    banner: (
      <>
        {jellyDefs}
        {lockup(jellyMark, 34, 'jellyfin', { size: 21, w: 72, weight: 620 })}
      </>
    ),
    icon: (
      <>
        {jellyDefs}
        {jellyMark(50, 50, 62)}
      </>
    ),
  },
  kodi: {
    banner: lockup(path(D.kodi, '#17b2e7'), 34, 'KODI', { size: 23, w: 62, weight: 800 }),
    icon: path(D.kodi, '#17b2e7')(50, 50, 60),
  },
  vlc: {
    banner: lockup(path(D.vlc, '#ff8800'), 34, 'VLC', { size: 25, w: 52, weight: 820 }),
    icon: path(D.vlc, '#ff8800')(50, 50, 60),
  },
  smarttube: {
    banner: lockup(smartTubeMark, 30, 'SmartTube', { size: 18, w: 86, weight: 700 }),
    icon: smartTubeMark(50, 50, 62),
  },
  twitch: {
    banner: lockup(path(D.twitch, '#fff'), 30, 'twitch', { size: 25, w: 70, weight: 820 }),
    icon: path(D.twitch, '#fff')(50, 50, 58),
  },
  tubi: {
    banner: wordmark(D.tubi, '#fff000', 98),
    icon: wordmark(D.tubi, '#fff000', 76, 50, 50),
  },
  pluto: {
    banner: (
      <>
        <Word x={31} y={55} size={29} w={68} weight={820}>
          pluto
        </Word>
        <Word x={104} y={55} size={29} w={26} weight={820} fill="#fff200">
          tv
        </Word>
      </>
    ),
    icon: (
      <>
        <Word x={50} y={50} size={28} w={64} weight={820} anchor="middle">
          pluto
        </Word>
        <Word x={50} y={76} size={26} w={24} weight={820} fill="#fff200" anchor="middle">
          tv
        </Word>
      </>
    ),
  },
  crunchyroll: {
    banner: lockup(path(D.crunchyroll, '#fff'), 30, 'crunchyroll', { size: 17, w: 94, weight: 700 }),
    icon: path(D.crunchyroll, '#fff')(50, 50, 60),
  },
  stremio: {
    banner: lockup(path(D.stremio, '#fff'), 32, 'Stremio', { size: 21, w: 74, weight: 700 }),
    icon: path(D.stremio, '#fff')(50, 50, 58),
  },
  spotify: {
    banner: lockup(path(D.spotify, '#1ed760'), 32, 'Spotify', { size: 23, w: 76, weight: 700 }),
    icon: path(D.spotify, '#1ed760')(50, 50, 60),
  },
  ytmusic: {
    banner: lockup(ytMusicMark, 30, 'Music', { size: 23, w: 62, weight: 700 }),
    icon: ytMusicMark(50, 50, 62),
  },
  applemusic: {
    banner: lockup(path(D.applemusic, '#fff'), 30, 'Apple Music', { size: 18, w: 94, weight: 620 }),
    icon: path(D.applemusic, '#fff')(50, 50, 58),
  },
  pandora: {
    banner: lockup(path(D.pandora, '#fff'), 28, 'pandora', { size: 23, w: 84, weight: 720 }),
    icon: path(D.pandora, '#fff')(50, 50, 54),
  },
  steam: {
    banner: lockup(path(D.steam, '#fff'), 32, 'STEAM LINK', { size: 15, w: 86, weight: 720 }),
    icon: path(D.steam, '#fff')(50, 50, 58),
  },
  geforce: {
    banner: lockup(path(D.nvidia, '#76b900'), 32, 'GeForce NOW', { size: 15, w: 88, weight: 800 }),
    icon: path(D.nvidia, '#76b900')(50, 50, 60),
  },
  chrome: {
    banner: lockup(chromeMark, 32, 'Chrome', { size: 22, w: 72, weight: 600 }),
    icon: chromeMark(50, 50, 60),
  },
  playstore: {
    banner: lockup(playMark, 30, 'Google Play', { size: 19, w: 96, weight: 600, gap: 9 }),
    icon: playMark(50, 50, 54),
  },
  screencast: {
    banner: lockup(lucideMark(Cast, 'var(--signal-ink)'), 30, 'ScreenCast', { size: 19, w: 96, weight: 620 }),
    icon: lucideMark(Cast, 'var(--signal-ink)')(50, 50, 52),
  },
  files: {
    banner: lockup(lucideMark(FolderOpen, '#ffc65c'), 30, 'Files', { size: 21, w: 48, weight: 620 }),
    icon: lucideMark(FolderOpen, '#ffc65c')(50, 50, 52),
  },
  settings: {
    banner: lockup(lucideMark(Settings, '#c9ced8'), 28, 'Settings', { size: 20, w: 76, weight: 620 }),
    icon: lucideMark(Settings, '#c9ced8')(50, 50, 52),
  },
};

export function glyphArt(glyph: Glyph): GlyphArt | undefined {
  return ART[glyph];
}
