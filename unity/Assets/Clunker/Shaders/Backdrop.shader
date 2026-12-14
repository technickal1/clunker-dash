// The far hills: unlit colors from the palette, blended part way to the road's fog color, and never hidden by Unity's
// scene fog (which ends well before them). Drawn behind everything else.
Shader "Clunker/Backdrop"
{
    Properties { _BaseMap ("Palette", 2D) = "white" {} _FogColor ("Fog color", Color) = (1, 1, 1, 1) _FogMix ("Fog mix", Range(0, 1)) = .45 }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+10" }
        Pass
        {
            Name "Backdrop"
            Tags { "LightMode" = "UniversalForward" }
            Cull Back ZWrite On
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            TEXTURE2D(_BaseMap); SAMPLER(sampler_BaseMap);
            CBUFFER_START(UnityPerMaterial)
                float4 _BaseMap_ST; half4 _FogColor; half _FogMix;
            CBUFFER_END
            struct Attributes { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };
            struct Varyings { float4 positionCS : SV_POSITION; float2 uv : TEXCOORD0; };
            Varyings vert (Attributes i) { Varyings o; o.positionCS = TransformObjectToHClip(i.positionOS.xyz); o.uv = i.uv; return o; }
            half4 frag (Varyings i) : SV_Target { half3 c = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, i.uv).rgb; return half4(lerp(c, _FogColor.rgb, _FogMix), 1); }
            ENDHLSL
        }
    }
}
