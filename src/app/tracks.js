// Choosing what plays: the subtitle files of a video, and the audio and
// video tracks of files with more than one (those play with the WebCodecs
// player, see ../webcodecs/player.js; the <video> element can't switch).
//
// Choices carry over to the next video in the playlist: a language picked
// for the subtitles or the audio is picked again where the next video has
// it, and subtitles turned off stay off.
import { video } from './dom.js';
import { session } from './session.js';
import { flash, showWarning } from './messages.js';
import { addSubtitles } from '../lib/subtitles.js';
import {
  audioTrackLabel,
  languageOf,
  subtitleFileLabel,
  videoTrackLabel,
} from '../lib/track-labels.js';

const remembered = {
  subtitleLanguage: undefined,
  subtitlesOn: true,
  audioLanguage: undefined,
};

// The user's languages, for a first choice of subtitles.
const userLanguages = () =>
  (navigator.languages ?? [navigator.language]).map(languageOf);

// --- Subtitles -----------------------------------------------------------------

// Adds a subtitle file to the video that plays; resolves with its place in
// session.subtitles, or -1 if it couldn't be read.
export async function addSubtitleFile(file) {
  const { label, language } = subtitleFileLabel(file.name, session.file.name);
  const current = session.file;
  try {
    const track = await addSubtitles(video, file, { label, language });
    if (!session.isCurrent(current)) return -1;
    session.subtitles.push({ label, language, track });
    return session.subtitles.length - 1;
  } catch {
    showWarning(`Couldn't load subtitles from ${file.name}`);
    return -1;
  }
}

// After a video's subtitle files are added: picks one, as remembered, or in
// the user's language, or the first.
export function pickSubtitles() {
  const { subtitles } = session;
  if (!subtitles.length) return;
  const wanted = [remembered.subtitleLanguage, ...userLanguages()];
  const index = wanted
    .map(language => subtitles.findIndex(s => s.language === language))
    .find(i => i >= 0);
  showSubtitles(index ?? 0, remembered.subtitlesOn);
}

function showSubtitles(index, visible = true) {
  session.subtitleIndex = index;
  session.subtitlesVisible = visible;
  session.emit('subtitleschange');
}

// Shows the subtitles at `index`, or none (-1). A choice the user makes.
export function chooseSubtitles(index) {
  if (index < 0) {
    session.subtitlesVisible = false;
    remembered.subtitlesOn = false;
    session.emit('subtitleschange');
    flash('subtitles-off', 'Subtitles off');
    return;
  }
  const subtitles = session.subtitles[index];
  if (!subtitles) return;
  remembered.subtitleLanguage = subtitles.language ?? undefined;
  remembered.subtitlesOn = true;
  showSubtitles(index);
  flash('subtitles', subtitles.label);
}

// Turns the chosen subtitles on or off. Returns whether they show now, or
// null if the video has none.
export function toggleSubtitles() {
  if (!session.subtitles.length) return null;
  const visible = !session.subtitlesVisible;
  remembered.subtitlesOn = visible;
  showSubtitles(Math.max(session.subtitleIndex, 0), visible);
  return visible;
}

// Goes through the subtitles, then off, then the first again.
export function cycleSubtitles() {
  const { subtitles, subtitleIndex, subtitlesVisible } = session;
  if (!subtitles.length) return null;
  const next = subtitlesVisible ? subtitleIndex + 1 : 0;
  chooseSubtitles(next < subtitles.length ? next : -1);
  return true;
}

export const subtitleChoices = () =>
  session.subtitles.map((subtitles, index) => ({
    label: subtitles.label,
    selected: session.subtitlesVisible && index === session.subtitleIndex,
  }));

// --- Audio and video tracks ---------------------------------------------------

const tracksOf = kind =>
  session.usesWebCodecs ? session.media[`${kind}Tracks`] : [];

export const audioChoices = () =>
  tracksOf('audio').map(track => ({
    label: audioTrackLabel(track),
    selected: track.selected,
  }));

export const videoChoices = () =>
  tracksOf('video').map(track => ({
    label: videoTrackLabel(track),
    selected: track.selected,
  }));

async function selectTrack(kind, index, label) {
  const ok =
    await session.media[
      kind === 'audio' ? 'selectAudioTrack' : 'selectVideoTrack'
    ](index);
  if (!ok) {
    showWarning(`Can't play the ${kind} track ${label}`);
    return false;
  }
  session.emit('trackschange');
  return true;
}

export async function chooseAudioTrack(index) {
  const track = tracksOf('audio')[index];
  if (!track) return;
  const label = audioTrackLabel(track);
  if (!(await selectTrack('audio', index, label))) return;
  remembered.audioLanguage = languageOf(track.language) ?? undefined;
  flash('volume-high', label);
}

export async function chooseVideoTrack(index) {
  const track = tracksOf('video')[index];
  if (!track) return;
  const label = videoTrackLabel(track);
  if (await selectTrack('video', index, label)) flash('fit-contain', label);
}

// Goes to the next audio track. Returns false when there is only one.
export function cycleAudioTrack() {
  const tracks = tracksOf('audio');
  if (tracks.length < 2) return false;
  const current = tracks.findIndex(track => track.selected);
  chooseAudioTrack((current + 1) % tracks.length);
  return true;
}

// A new file plays the audio in the remembered language, if it has it.
async function applyAudioLanguage() {
  if (!remembered.audioLanguage) return;
  const tracks = tracksOf('audio');
  const index = tracks.findIndex(
    track => languageOf(track.language) === remembered.audioLanguage,
  );
  if (index >= 0 && !tracks[index].selected)
    await selectTrack('audio', index, audioTrackLabel(tracks[index]));
}

export function setupTracks() {
  session.on('load', () => {
    session.subtitles = [];
    session.subtitleIndex = -1;
  });
  session.on('loadedmetadata', applyAudioLanguage);
}
