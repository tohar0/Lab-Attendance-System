'use client';
import { supabase } from '@/lib/supabase';
import GamePanel from './GamePanel';

export default function LabGame({player}:{player:string}) {
  return <GamePanel client={supabase} player={player}/>;
}
