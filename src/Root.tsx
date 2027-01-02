import React from "react";
import {Composition} from "remotion";
import {Marche} from "../projects/01-marche-2d/Marche";
import {Marche3D} from "../projects/02-marche-3d/Marche3D";
import {Marche3D2} from "../projects/03-marche-personnage/Marche3D2";
import {Rencontre} from "../projects/04-rencontre/Rencontre";

export const Root = () => (
  <>
    <Composition id="Marche" component={Marche}
      durationInFrames={150} fps={30} width={1280} height={720} />
    <Composition id="Marche3D" component={Marche3D}
      durationInFrames={150} fps={30} width={1280} height={720} />
    <Composition id="Marche3D2" component={Marche3D2}
      durationInFrames={150} fps={30} width={1280} height={720} />
    <Composition id="Rencontre" component={Rencontre}
      durationInFrames={240} fps={30} width={1280} height={720} />
  </>
);
