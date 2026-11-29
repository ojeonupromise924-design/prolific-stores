import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export enum WalletRestrictionAction {
  FREEZE = 'FREEZE',
  UNFREEZE = 'UNFREEZE',
  INVESTIGATE = 'INVESTIGATE',
}

export class WalletRestrictionDto {
  @IsEnum(WalletRestrictionAction)
  action!: WalletRestrictionAction;

  @IsString()
  @MaxLength(255)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
