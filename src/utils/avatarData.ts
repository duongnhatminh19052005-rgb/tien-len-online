export interface AvatarDefinition {
  id: string;
  label: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
}

export const AVATARS: AvatarDefinition[] = [
  { id: 'dragon', label: 'Rồng Vàng', bgFrom: '#164e3f', bgTo: '#09241d', accent: '#f5d061' },
  { id: 'phoenix', label: 'Phượng Đỏ', bgFrom: '#581c1c', bgTo: '#280b0b', accent: '#fbbf24' },
  { id: 'tiger', label: 'Hổ Trắng', bgFrom: '#334155', bgTo: '#0f172a', accent: '#f8fafc' },
  { id: 'carp', label: 'Cá Chép', bgFrom: '#134e4a', bgTo: '#042f2e', accent: '#fb923c' },
  { id: 'cat', label: 'Mèo Tài Lộc', bgFrom: '#78350f', bgTo: '#2e1305', accent: '#fde68a' },
  { id: 'crane', label: 'Lão Hạc', bgFrom: '#1e3a5f', bgTo: '#0c192c', accent: '#bae6fd' },
  { id: 'lotus', label: 'Cô Ba', bgFrom: '#6b1d45', bgTo: '#2c0a1d', accent: '#fbcfe8' },
  { id: 'knight', label: 'Hiệp Sĩ', bgFrom: '#27303f', bgTo: '#111620', accent: '#d4af37' },
];
