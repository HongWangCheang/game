"""
海豹翻身建模优化脚本 — 在 Blender 中打开海豹 .blend 后运行
使用方法：Blender → Scripting 标签 → 打开此脚本 → 运行

功能：
1. 体型重塑（压扁身体、增加趴地感）
2. 面部优化（眼睛、鼻子比例调整）
3. 翻身骨骼系统（5段脊柱 + 前鳍 IK）
4. SSS 材质（柔软半透明白毛质感）
5. 翻身动画关键帧（20帧 sprite sheet）
6. 相机 + 渲染设置（自动输出 sprite sheet）
"""

import bpy
import math
from mathutils import Vector, Euler

# ============================================================
# 配置 — 根据你的场景修改
# ============================================================
SEAL_OBJ_NAME = None  # None = 自动查找最大的 mesh；或填 "seal" 等名称
SPRITE_COLS = 5
SPRITE_ROWS = 4
TOTAL_FRAMES = SPRITE_COLS * SPRITE_ROWS  # 20
RENDER_RES = 512  # 每帧分辨率
OUTPUT_PATH = "//seal_roll_sprite.png"

# ============================================================
# 工具函数
# ============================================================

def find_seal_mesh():
    """找到场景中最大的 mesh 作为海豹"""
    if SEAL_OBJ_NAME:
        return bpy.data.objects.get(SEAL_OBJ_NAME)
    biggest = None
    max_vol = 0
    for obj in bpy.data.objects:
        if obj.type == 'MESH':
            dims = obj.dimensions
            vol = dims.x * dims.y * dims.z
            if vol > max_vol:
                max_vol = vol
                biggest = obj
    return biggest


def deselect_all():
    bpy.ops.object.select_all(action='DESELECT')


def select_obj(obj):
    deselect_all()
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


# ============================================================
# 1. 体型重塑 — 用 lattice 变形压扁身体
# ============================================================

def reshape_body(seal):
    """添加 Lattice 修改器，把身体压扁、增加趴地重量感"""
    print(">>> 体型重塑：添加 Lattice 压扁身体...")

    # 创建 lattice
    bpy.ops.object.add(type='LATTICE', location=seal.location)
    lattice_obj = bpy.context.active_object
    lattice_obj.name = "Seal_Reshape_Lattice"
    lattice = lattice_obj.data

    # lattice 尺寸覆盖海豹
    lattice_obj.dimensions = seal.dimensions * 1.2
    lattice_obj.location = seal.location

    # 设置分辨率
    lattice.points_u = 4  # 左右
    lattice.points_v = 3  # 前后
    lattice.points_w = 3  # 上下

    # 压扁上半部分（模拟趴地重力感）
    for pt in lattice.points:
        # 上层点往下压
        if pt.co_deform.z > 0.3:
            pt.co_deform.z *= 0.65  # 压扁 35%
        # 底部点稍微展开（趴地接触面更大）
        if pt.co_deform.z < -0.3:
            pt.co_deform.x *= 1.15
            pt.co_deform.y *= 1.1

    # 给海豹添加 lattice modifier
    select_obj(seal)
    mod = seal.modifiers.new("Reshape", 'LATTICE')
    mod.object = lattice_obj

    return lattice_obj


# ============================================================
# 2. 面部优化提示
# ============================================================

def adjust_face_guide(seal):
    """在控制台打印面部调整指南（面部顶点需要手动 sculpt）"""
    print("""
>>> 面部优化指南（需手动 Sculpt）：
    - 眼睛：放大 1.3x，下移到脸部中下 1/3 处，间距加宽
    - 鼻子：椭圆形，放大 1.5x，加 Glossy 高光
    - 脸颊：用 Inflate brush 让两侧更圆润（馒头感）
    - 嘴巴：一条浅浅的微笑弧线
    - 胡须：Particle Hair，6-8 根，从鼻子两侧向外散开

    Sculpt 快捷操作：
    Tab → Sculpt Mode
    G = Grab（拖拽顶点）
    I = Inflate（膨胀）
    S + Shift = Smooth（平滑）
    F = Flatten（压平）
""")


# ============================================================
# 3. 骨骼系统 — 翻身用的 Armature
# ============================================================

def create_roll_armature(seal):
    """创建 5 段脊柱 + 前鳍骨骼，适合翻身动画"""
    print(">>> 创建翻身骨骼系统...")

    bbox = seal.bound_box
    center = seal.location
    length = seal.dimensions.y  # 身体长度（前后）
    width = seal.dimensions.x
    height = seal.dimensions.z

    # 创建 armature
    bpy.ops.object.add(type='ARMATURE', location=center)
    arm_obj = bpy.context.active_object
    arm_obj.name = "Seal_Armature"
    arm = arm_obj.data
    arm.name = "Seal_Rig"

    bpy.ops.object.mode_set(mode='EDIT')

    # --- 脊柱骨骼（5段）---
    spine_names = ["Spine_Tail", "Spine_Lower", "Spine_Belly", "Spine_Upper", "Spine_Head"]
    seg_len = length / 5
    prev_bone = None

    for i, name in enumerate(spine_names):
        bone = arm.edit_bones.new(name)
        y_start = -length / 2 + i * seg_len
        y_end = y_start + seg_len
        bone.head = Vector((0, y_start, 0))
        bone.tail = Vector((0, y_end, 0))
        if prev_bone:
            bone.parent = prev_bone
            bone.use_connect = True
        prev_bone = bone

    # --- 前鳍（左右）---
    head_bone = arm.edit_bones["Spine_Head"]
    for side, sign in [("L", 1), ("R", -1)]:
        flipper = arm.edit_bones.new(f"Flipper_{side}")
        flipper.head = Vector((sign * width * 0.15, head_bone.head.y, -height * 0.2))
        flipper.tail = Vector((sign * width * 0.4, head_bone.head.y - seg_len * 0.3, -height * 0.3))
        flipper.parent = arm.edit_bones["Spine_Upper"]

    # --- 后鳍（尾部）---
    tail_bone = arm.edit_bones["Spine_Tail"]
    rear_flipper = arm.edit_bones.new("Rear_Flipper")
    rear_flipper.head = tail_bone.head
    rear_flipper.tail = Vector((0, tail_bone.head.y - seg_len * 0.6, -height * 0.1))
    rear_flipper.parent = tail_bone

    # --- 腹部支点骨骼（翻身旋转中心）---
    belly = arm.edit_bones.new("Belly_Pivot")
    belly.head = Vector((0, 0, -height * 0.3))
    belly.tail = Vector((0, 0, height * 0.1))
    belly.parent = arm.edit_bones["Spine_Belly"]

    bpy.ops.object.mode_set(mode='OBJECT')

    # 绑定海豹到骨骼
    select_obj(seal)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')

    print(f"    骨骼已创建：{len(arm.bones)} 块骨骼")
    return arm_obj


# ============================================================
# 4. SSS 材质 — 柔软白色海豹皮肤
# ============================================================

def create_seal_material(seal):
    """SSS 半透明白色材质，模拟参考图的柔软质感"""
    print(">>> 创建 SSS 海豹材质...")

    mat = bpy.data.materials.new("Seal_Skin")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links

    # 清空默认节点
    nodes.clear()

    # Principled BSDF
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.location = (0, 0)
    # 偏暖白色
    bsdf.inputs['Base Color'].default_value = (0.96, 0.953, 0.94, 1.0)
    # SSS
    bsdf.inputs['Subsurface Weight'].default_value = 0.15
    bsdf.inputs['Subsurface Radius'].default_value = (1.0, 0.8, 0.6)
    # 微粗糙度（绒毛感）
    bsdf.inputs['Roughness'].default_value = 0.7
    # 轻微光泽（湿润鼻子区域另做）
    bsdf.inputs['Coat Weight'].default_value = 0.05
    bsdf.inputs['Coat Roughness'].default_value = 0.3

    # Output
    output = nodes.new('ShaderNodeOutputMaterial')
    output.location = (300, 0)
    links.new(bsdf.outputs['BSDF'], output.inputs['Surface'])

    # 应用
    if seal.data.materials:
        seal.data.materials[0] = mat
    else:
        seal.data.materials.append(mat)

    # --- 眼睛材质（如果有单独的眼睛 mesh）---
    eye_mat = bpy.data.materials.new("Seal_Eyes")
    eye_mat.use_nodes = True
    eye_nodes = eye_mat.node_tree.nodes
    eye_links = eye_mat.node_tree.links
    eye_nodes.clear()

    eye_bsdf = eye_nodes.new('ShaderNodeBsdfPrincipled')
    eye_bsdf.inputs['Base Color'].default_value = (0.02, 0.02, 0.02, 1.0)  # 黑色
    eye_bsdf.inputs['Roughness'].default_value = 0.05  # 高光泽
    eye_bsdf.inputs['Coat Weight'].default_value = 1.0  # 反光层
    eye_bsdf.inputs['Coat Roughness'].default_value = 0.02

    eye_output = eye_nodes.new('ShaderNodeOutputMaterial')
    eye_output.location = (300, 0)
    eye_links.new(eye_bsdf.outputs['BSDF'], eye_output.inputs['Surface'])

    # 鼻子材质
    nose_mat = bpy.data.materials.new("Seal_Nose")
    nose_mat.use_nodes = True
    nose_nodes = nose_mat.node_tree.nodes
    nose_links = nose_mat.node_tree.links
    nose_nodes.clear()

    nose_bsdf = nose_nodes.new('ShaderNodeBsdfPrincipled')
    nose_bsdf.inputs['Base Color'].default_value = (0.03, 0.03, 0.03, 1.0)
    nose_bsdf.inputs['Roughness'].default_value = 0.15  # 湿润感
    nose_bsdf.inputs['Subsurface Weight'].default_value = 0.05

    nose_output = nose_nodes.new('ShaderNodeOutputMaterial')
    nose_output.location = (300, 0)
    nose_links.new(nose_bsdf.outputs['BSDF'], nose_output.inputs['Surface'])

    print("    材质已创建：Seal_Skin (SSS), Seal_Eyes (Glossy), Seal_Nose (Wet)")
    print("    提示：手动将 Seal_Eyes 赋给眼睛面，Seal_Nose 赋给鼻子面")

    return mat


# ============================================================
# 5. 翻身动画关键帧
# ============================================================

def create_roll_animation(arm_obj):
    """20 帧翻身动画：趴着 → 侧翻 → 仰面 → 侧翻 → 趴回"""
    print(">>> 创建翻身动画关键帧...")

    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES

    select_obj(arm_obj)
    bpy.ops.object.mode_set(mode='POSE')

    # 主要用 Belly_Pivot 骨骼做整体翻转
    belly = arm_obj.pose.bones.get("Belly_Pivot")
    head = arm_obj.pose.bones.get("Spine_Head")
    upper = arm_obj.pose.bones.get("Spine_Upper")
    tail = arm_obj.pose.bones.get("Spine_Tail")
    flipper_l = arm_obj.pose.bones.get("Flipper_L")
    flipper_r = arm_obj.pose.bones.get("Flipper_R")

    if not belly:
        print("    错误：找不到 Belly_Pivot 骨骼")
        bpy.ops.object.mode_set(mode='OBJECT')
        return

    # 关键帧定义：(帧, Y轴旋转角度, 头部偏移, 鳍摆动)
    keyframes = [
        # 帧    整体翻转   头部晃动   尾部晃动   左鳍    右鳍
        (1,     0,         0,         0,         0,      0),      # 趴着（正面）
        (3,     30,        10,        -5,        20,     -10),    # 开始侧翻
        (5,     90,        15,        -10,       45,     -30),    # 完全侧躺
        (7,     120,       5,         -8,        30,     -45),    # 继续翻
        (10,    180,       0,         0,         60,     60),     # 仰面朝天（四脚朝天）
        (12,    210,       -5,        5,         45,     30),     # 开始翻回
        (14,    270,       -15,       10,        -30,    45),     # 另一侧侧躺
        (17,    330,       -10,       5,         -20,    10),     # 快回来了
        (20,    360,       0,         0,         0,      0),      # 回到趴着
    ]

    for frame, roll, head_tilt, tail_tilt, fl_rot, fr_rot in keyframes:
        scene.frame_set(frame)

        # 整体翻转（绕身体纵轴 Y 旋转）
        belly.rotation_euler = Euler((0, math.radians(roll), 0), 'XYZ')
        belly.keyframe_insert(data_path="rotation_euler", frame=frame)

        # 头部晃动
        if head:
            head.rotation_euler = Euler((math.radians(head_tilt), 0, math.radians(head_tilt * 0.5)), 'XYZ')
            head.keyframe_insert(data_path="rotation_euler", frame=frame)

        # 尾部
        if tail:
            tail.rotation_euler = Euler((math.radians(tail_tilt), 0, 0), 'XYZ')
            tail.keyframe_insert(data_path="rotation_euler", frame=frame)

        # 前鳍
        if flipper_l:
            flipper_l.rotation_euler = Euler((math.radians(fl_rot), 0, math.radians(fl_rot * 0.3)), 'XYZ')
            flipper_l.keyframe_insert(data_path="rotation_euler", frame=frame)
        if flipper_r:
            flipper_r.rotation_euler = Euler((math.radians(fr_rot), 0, math.radians(-fr_rot * 0.3)), 'XYZ')
            flipper_r.keyframe_insert(data_path="rotation_euler", frame=frame)

    # 设置所有 F-curve 为平滑插值
    if arm_obj.animation_data and arm_obj.animation_data.action:
        for fcurve in arm_obj.animation_data.action.fcurves:
            for keyframe_point in fcurve.keyframe_points:
                keyframe_point.interpolation = 'BEZIER'
                keyframe_point.easing = 'AUTO'

    bpy.ops.object.mode_set(mode='OBJECT')
    print(f"    动画已创建：{len(keyframes)} 个关键帧，共 {TOTAL_FRAMES} 帧")


# ============================================================
# 6. 相机 + 渲染 + Sprite Sheet 设置
# ============================================================

def setup_render(seal):
    """设置相机角度和渲染参数，输出 sprite sheet"""
    print(">>> 设置渲染...")

    scene = bpy.context.scene

    # 相机：正前方偏上 30°
    cam_data = bpy.data.cameras.new("SpriteCamera")
    cam_obj = bpy.data.objects.new("SpriteCamera", cam_data)
    scene.collection.objects.link(cam_obj)

    dist = max(seal.dimensions) * 2.5
    angle_rad = math.radians(30)
    cam_obj.location = Vector((
        0,
        -dist * math.cos(angle_rad),
        dist * math.sin(angle_rad) + seal.location.z
    ))
    cam_obj.rotation_euler = Euler((math.radians(60), 0, 0), 'XYZ')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = max(seal.dimensions) * 1.8
    scene.camera = cam_obj

    # 渲染设置
    scene.render.resolution_x = RENDER_RES
    scene.render.resolution_y = RENDER_RES
    scene.render.film_transparent = True  # 透明背景
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'

    # Cycles（更好的 SSS）或 EEVEE
    if bpy.app.version >= (4, 0, 0):
        scene.render.engine = 'BLENDER_EEVEE_NEXT'
    else:
        scene.render.engine = 'BLENDER_EEVEE'

    # 采样
    scene.eevee.taa_render_samples = 64

    print(f"    相机：正交，正前方偏上 30°")
    print(f"    渲染：{RENDER_RES}x{RENDER_RES} PNG RGBA 透明背景")

    return cam_obj


def render_sprite_sheet():
    """逐帧渲染后拼成 sprite sheet"""
    print(">>> 渲染 Sprite Sheet...")
    print(f"    {SPRITE_COLS}x{SPRITE_ROWS} = {TOTAL_FRAMES} 帧")

    scene = bpy.context.scene
    w = RENDER_RES
    h = RENDER_RES

    # 先逐帧渲染
    frames = []
    for i in range(TOTAL_FRAMES):
        frame = i + 1
        scene.frame_set(frame)
        scene.render.filepath = f"//tmp_seal_frame_{frame:03d}"
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(bpy.path.abspath(f"//tmp_seal_frame_{frame:03d}.png"))
        frames.append(img)

    # 创建 sprite sheet 图片
    sheet_w = w * SPRITE_COLS
    sheet_h = h * SPRITE_ROWS
    sheet = bpy.data.images.new("SealRollSpriteSheet", sheet_w, sheet_h, alpha=True)

    import numpy as np
    sheet_pixels = np.zeros(sheet_w * sheet_h * 4, dtype=np.float32)

    for idx, img in enumerate(frames):
        row = idx // SPRITE_COLS
        col = idx % SPRITE_COLS
        frame_pixels = np.array(img.pixels[:], dtype=np.float32)

        for y in range(h):
            src_start = y * w * 4
            src_end = src_start + w * 4
            # sprite sheet 的 y 是从底部开始的，需要翻转行
            dst_y = (SPRITE_ROWS - 1 - row) * h + y
            dst_start = (dst_y * sheet_w + col * w) * 4
            dst_end = dst_start + w * 4
            sheet_pixels[dst_start:dst_end] = frame_pixels[src_start:src_end]

    sheet.pixels.foreach_set(sheet_pixels)
    sheet.filepath_raw = bpy.path.abspath(OUTPUT_PATH)
    sheet.file_format = 'PNG'
    sheet.save()

    # 清理临时帧
    import os
    for i in range(TOTAL_FRAMES):
        tmp = bpy.path.abspath(f"//tmp_seal_frame_{i+1:03d}.png")
        if os.path.exists(tmp):
            os.remove(tmp)

    print(f"    Sprite sheet 已保存：{OUTPUT_PATH}")
    print(f"    尺寸：{sheet_w}x{sheet_h}")


# ============================================================
# 主函数
# ============================================================

def main():
    print("=" * 60)
    print("  海豹翻身建模优化脚本")
    print("=" * 60)

    seal = find_seal_mesh()
    if not seal:
        print("错误：场景中没有找到 mesh 对象！")
        print("请打开包含海豹模型的 .blend 文件后重新运行。")
        return

    print(f"\n找到海豹模型：'{seal.name}'")
    print(f"尺寸：{seal.dimensions.x:.2f} x {seal.dimensions.y:.2f} x {seal.dimensions.z:.2f}")

    # 步骤 1：体型重塑
    lattice = reshape_body(seal)

    # 步骤 2：面部优化提示
    adjust_face_guide(seal)

    # 步骤 3：骨骼系统
    arm_obj = create_roll_armature(seal)

    # 步骤 4：SSS 材质
    create_seal_material(seal)

    # 步骤 5：翻身动画
    create_roll_animation(arm_obj)

    # 步骤 6：相机 + 渲染设置
    setup_render(seal)

    print("\n" + "=" * 60)
    print("  优化完成！")
    print("=" * 60)
    print("""
下一步：
1. 检查 Lattice 压扁效果，微调 lattice 控制点
2. 进入 Sculpt 模式手动调整面部（参见控制台指南）
3. 播放动画预览翻身效果（Spacebar）
4. 满意后取消下面一行的注释来渲染 sprite sheet：
""")
    print("# render_sprite_sheet()")
    print("\n或者在 Blender Python 控制台手动调用：")
    print(">>> import optimize_seal; optimize_seal.render_sprite_sheet()")


if __name__ == "__main__":
    main()
