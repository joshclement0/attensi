import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  BeforeInsert,
  BeforeUpdate,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { PlayerEntity } from './PlayerEntity';

@Entity('playthroughs')
@Index(['playerId', 'createdAt'])
export class PlaythroughEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int', name: 'player_id', nullable: false })
  playerId!: number;

  // Client-provided segment start time — stored as timestamptz (UTC).
  @Column({ type: 'timestamptz', name: 'started_at', nullable: false })
  startedAt!: Date;

  @Column({ type: 'int', nullable: false })
  score!: number;

  @Column({ type: 'int', name: 'time_spent', nullable: false })
  timeSpent!: number;

  // Server-set receipt timestamp — acts as the authoritative recorded_at.
  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;

  @ManyToOne(() => PlayerEntity, (player) => player.playthroughs, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'player_id' })
  player!: PlayerEntity;

  @BeforeInsert()
  setCreatedAt() {
    const now = new Date();
    this.createdAt = now;
    this.updatedAt = now;
  }

  @BeforeUpdate()
  setUpdatedAt() {
    this.updatedAt = new Date();
  }
}
