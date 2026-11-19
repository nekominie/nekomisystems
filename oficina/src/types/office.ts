export type EntityCategory = 'Employee' | 'Pet' | 'Prop';

export type EntityRole =
  | 'Dev'
  | 'Manager'
  | 'SysAdmin'
  | 'Intern'
  | 'Roomba'
  | 'Cat'
  | 'Bug'
  | 'FoodProp'
  | 'DecorProp';

export type EntityState =
  | 'Idle'
  | 'Moving'
  | 'Working'
  | 'Talking'
  | 'Panicking'
  | 'Dancing';

export interface OfficeEntity {
  id: string;
  name: string;
  creator: string;
  catchphrase: string;
  category: EntityCategory;
  role: EntityRole;
  spriteBase64: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  state: EntityState;
  currentSpeech: string | null;
  createdAt: string;
}

export type ChaosType = 'None' | 'Pizza' | 'ServerDown' | 'HappyHour';

export interface ChaosState {
  type: ChaosType;
  activeUntil: string;
  isActive: boolean;
  description: string;
}

export interface ZoneDefinition {
  id: string;
  name: string;
  subtitle: string;
  icon: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  bgGradient: string;
  borderColor: string;
  badgeBg: string;
}
